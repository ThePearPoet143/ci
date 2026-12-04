// HQ-67 test: the text check in TypeScript, a line-for-line port of ../text-check/TextCheck.ps1.
// https://www.conventionalcommits.org/en/v1.0.0/
import { fileURLToPath } from "node:url";

export const prTypes = ["feat", "fix", "docs", "chore", "refactor", "test", "ci", "build", "perf", "style"];
const robot = String.fromCodePoint(0x1f916);
// .NET's \W is "not a word character", where word = letters, marks, decimal digits, connector punctuation.
const nonWord = "[^\\p{L}\\p{Mn}\\p{Nd}\\p{Pc}]";

export function wordCount(text: string): number {
  return (text.match(/[\p{L}\p{N}][\p{L}\p{N}'’.\-_/]*/gu) ?? []).length;
}

export function prType(title: string): string | undefined {
  return /^([a-z]+)(\([a-z0-9.\-]+\))?!?: /.exec(title)?.[1];
}

function releaseTitle(title: string): boolean {
  return /^chore\(release\): (v\d+\.\d+\.\d+), (.+?) \([A-Z]+-\d+\)$/.test(title);
}

export function testPrTitle(title: string, issuePrefix: string, baseRef: string): string[] {
  const out: string[] = [];
  if (baseRef.toLowerCase() === "main" && !releaseTitle(title)) {
    out.push(`Title: a PR into main is a release, titled 'chore(release): vX.Y.Z, what it brings (${issuePrefix}-123)'`);
  }
  const type = prType(title);
  if (!type || !prTypes.includes(type)) {
    out.push(`Title: start with a type (${prTypes.join(", ")}), an optional (scope), then ': ', e.g. 'feat(doctor): ...'`);
  }
  if (!new RegExp(`\\(${issuePrefix}-\\d+\\)$`).test(title)) out.push(`Title: end with the issue key in brackets, e.g. (${issuePrefix}-123)`);
  if (title.length > 72) out.push(`Title: ${title.length} characters, over 72`);
  return out;
}

function section(body: string, heading: string): string | null {
  const h = heading.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const m = new RegExp(`^##\\s+${h}[^\\n]*\\n([\\s\\S]*?)(?=^##\\s|(?![\\s\\S]))`, "mu").exec(body);
  return m ? m[1].trim() : null;
}

export function testPrBody(type: string | undefined, body: string, maxWords = 120): string[] {
  const out: string[] = [];
  const lines = body.trimEnd().split(/\r?\n/);
  const last = lines[lines.length - 1].trim();
  const sections = lines.slice(0, -1).join("\n");
  const found: Record<string, string | null> = {};
  for (const name of ["Problem", "Change", "Scope", "Verification"]) {
    found[name] = section(sections, name);
    if (!found[name] || !found[name]!.trim()) out.push(`Description: needs a "## ${name}" section`);
  }
  const n = wordCount(`${found.Problem ?? ""} ${found.Change ?? ""}`);
  if (n > maxWords) out.push(`Problem and Change: ${n} words, over ${maxWords}`);

  const verification = found.Verification ?? "";
  if (verification && !new RegExp(`^${nonWord}*Not checked:[ \\t]*\\S`, "imu").test(verification)) {
    out.push(`Verification: add a "Not checked:" line saying what you couldn't check, or why nothing was left`);
  }
  if (type === "fix" && !/\bRed\b/i.test(verification)) out.push("Verification: a fix names the Red step, the test that failed before it");

  const example = `'${robot} Claude Opus 5.5 · Claude Code'`;
  if (!last.startsWith(robot)) out.push(`Last line: ${robot}, the model and its version, then the tool, e.g. ${example}`);
  else if (!/^\S+ [^·]*\d[^·]* · \S/u.test(last)) {
    out.push(/\d/.test(last) ? `Last line: name the tool after ' · ', e.g. ${example}` : `Last line: name the model's version, e.g. ${example}`);
  }
  return out;
}

export function check(title: string, body: string, issuePrefix: string, baseRef: string): string[] {
  return [...testPrTitle(title, issuePrefix, baseRef), ...testPrBody(prType(title), body)];
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const e = process.env;
  const problems = check(e.PR_TITLE ?? "", e.PR_BODY ?? "", e.ISSUE_PREFIX ?? "", e.BASE_REF ?? "");
  if (problems.length === 0) { console.log("Text check: passes."); process.exit(0); }
  for (const p of problems) console.log(`Text check: ${p}`);
  process.exit(1);
}
