// HQ-67 test: the TypeScript text check over the same corpus, compared with the PowerShell results.
import { readFileSync } from "node:fs";
import { check } from "../actions/text-check-ts/text-check.ts";

const [corpusPath, oldPath] = process.argv.slice(2);
const old: Record<string, string[] | string> = JSON.parse(readFileSync(oldPath, "utf8").replace(/^﻿/, ""));
const prs = readFileSync(corpusPath, "utf8").split("\n").filter((l) => l.trim()).map((l) => JSON.parse(l));
let same = 0, failingSame = 0; const diffs: string[] = [];
for (const pr of prs) {
  const key = `${pr.repo}#${pr.n}`;
  const a = ([] as string[]).concat(old[key] ?? []);
  const b = check(pr.title ?? "", pr.body ?? "", "HQ", pr.base ?? "");
  if (JSON.stringify(a) === JSON.stringify(b)) { same++; if (a.length) failingSame++; }
  else diffs.push(`${key}\n  PowerShell: ${JSON.stringify(a)}\n  TypeScript: ${JSON.stringify(b)}`);
}
console.log(`Node ${process.version}. ${prs.length} PRs: ${same} give the same result (${failingSame} of them with problems), ${diffs.length} differ.`);
for (const d of diffs) console.log(d);
process.exit(diffs.length ? 1 : 0);
