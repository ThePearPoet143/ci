// HQ-67 test: the TypeScript size count and verdict over the same PRs, compared with PowerShell.
import { readFileSync } from "node:fs";
import { numstat, effectiveLines, sizeLabel, verdict, isRelease } from "../actions/size-ts/size.ts";

const [corpusPath, oldPath] = process.argv.slice(2);
const old = JSON.parse(readFileSync(oldPath, "utf8").replace(/^\uFEFF/, ""));
const prs = readFileSync(corpusPath, "utf8").split("\n").filter((l) => l.trim()).map((l) => JSON.parse(l));
let same = 0, errors = 0; const diffs: string[] = []; const labels: Record<string, number> = {};
for (const pr of prs) {
  const key = `${pr.repo}#${pr.n}`;
  let mine: Record<string, unknown>;
  try {
    const lines = effectiveLines(numstat(pr.base, pr.head, `repos/${pr.repo}`));
    const label = sizeLabel(lines);
    const v = verdict(label, (pr.labels ?? []).includes("size-exempt"), isRelease(pr.baseRef, pr.headRef, pr.headRepo ?? "", pr.repoFull));
    mine = { lines, label, pass: v.pass, reviewAi: v.reviewAi, message: v.message };
    labels[label] = (labels[label] ?? 0) + 1;
  } catch { mine = { error: "git failed" }; errors++; }
  if (JSON.stringify(old[key]) === JSON.stringify(mine)) same++;
  else diffs.push(`${key}\n  PowerShell: ${JSON.stringify(old[key])}\n  TypeScript: ${JSON.stringify(mine)}`);
}
console.log(`Size: ${prs.length} PRs: ${same} the same, ${diffs.length} differ, ${errors} where git couldn't diff (in both). Labels: ${JSON.stringify(labels)}`);
for (const d of diffs) console.log(d);
process.exit(diffs.length ? 1 : 0);
