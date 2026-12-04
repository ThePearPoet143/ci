// HQ-67 test: the size check's count and verdict in TypeScript, a port of ../size/Size.ps1 and ../Git.ps1.
// https://pkg.go.dev/cmd/go#hdr-Test_packages
// https://github.com/kubernetes-sigs/prow/blob/main/pkg/plugins/size/size.go
import { execFileSync } from "node:child_process";

export const ignoredPaths = [
  "package-lock.json", "pnpm-lock.yaml", "yarn.lock", "*.lock", "Cargo.lock", "go.sum",
  "dist/**", "build/**", "vendor/**", "node_modules/**", "**/*.min.js", "**/*.generated.*", "changes/**",
];
export const testPaths = ["**/*.test.*", "**/*_test.go", "**/*.spec.*", "**/*.Tests.ps1", "**/__tests__/**", "**/test/**", "**/tests/**"];

export function globRegex(glob: string): RegExp {
  let re = glob.replace(/[\\*+?|{[()^$.#\s]/g, "\\$&")
    .replaceAll("\\*\\*/", "(.*/)?").replaceAll("\\*\\*", ".*").replaceAll("\\*", "[^/]*").replaceAll("\\?", "[^/]");
  if (!glob.includes("/")) re = `(.*/)?${re}`;
  return new RegExp(`^${re}$`, "i"); // PowerShell's -match ignores case
}
const matches = (path: string, globs: string[]) => globs.some((g) => globRegex(g).test(path));

export function numstat(base: string, head: string, cwd: string): string[] {
  const text = execFileSync("git", ["diff", "--numstat", "-z", `${base}...${head}`], { cwd, encoding: "utf8", maxBuffer: 1 << 28 });
  const fields = text.split("\0"), out: string[] = [];
  for (let i = 0; i < fields.length; i++) {
    const parts = fields[i].split("\t");
    if (parts.length < 3) continue;
    let path = parts.slice(2).join("\t");
    if (path === "") { path = fields[i + 2]; i += 2; }
    out.push(`${parts[0]}\t${parts[1]}\t${path}`);
  }
  return out;
}

export function effectiveLines(rows: string[], extraIgnored: string[] = []): number {
  const files = rows.flatMap((row) => {
    const [added, removed, ...rest] = row.split("\t"); const path = rest.join("\t");
    if (added === "-" || !path || matches(path, [...ignoredPaths, ...extraIgnored])) return [];
    return [{ lines: Number(added) + Number(removed), test: matches(path, testPaths) }];
  });
  const code = files.filter((f) => !f.test);
  return (code.length ? code : files).reduce((n, f) => n + f.lines, 0);
}

export function sizeLabel(lines: number): string {
  return lines >= 1000 ? "size:XXL" : lines >= 500 ? "size:XL" : lines >= 100 ? "size:L" : lines >= 30 ? "size:M" : lines >= 10 ? "size:S" : "size:XS";
}

export function verdict(label: string, exempt: boolean, release: boolean) {
  if (release) return { pass: true, reviewAi: false, message: `${label}, a release: its changes were sized and reviewed in dev.` };
  const big = label === "size:XL" || label === "size:XXL";
  return {
    pass: !big || exempt,
    reviewAi: label !== "size:XS" && label !== "size:S",
    message: big && !exempt ? `${label} is over 500 changed lines: split it, or label it size-exempt and say why in the description.` : big ? `${label}, labelled size-exempt.` : `${label}.`,
  };
}

export const isRelease = (base: string, head: string, headRepo: string, repo: string) =>
  base === "main" && head === "dev" && headRepo.toLowerCase() === repo.toLowerCase();
