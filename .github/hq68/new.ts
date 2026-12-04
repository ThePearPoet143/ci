// HQ-68 test: the review status, report comment and size labels in TypeScript, ports of
// ../actions/review/Review.ps1, ../actions/report/Report.ps1 and Invoke-Size.ps1, compared without writing.
import { readFileSync } from "node:fs";
import { wordCount } from "../actions/text-check-ts/text-check.ts";
import { effectiveLines, sizeLabel, verdict, isRelease } from "../actions/size-ts/size.ts";

const robot = String.fromCodePoint(0x1f916);
// review: https://docs.github.com/en/rest/commits/statuses
const marker = "<!-- review:ai -->";
const verdictRe = /^(Fixed in ([0-9a-f]{7,40})|By design|Noted|Not needed yet|Wrong)\b/;
const trusted = ["OWNER", "MEMBER", "COLLABORATOR"], trustedReviewer = "pearpoet-agents[bot]";

const reviewNeed = (labels: string[], base: string, lines: number) =>
  base !== "main" && (labels.some((l) => l.toLowerCase() === "review:ai") || verdict(sizeLabel(lines), false, false).reviewAi);

function findReview(comments: any[]) {
  const found = comments.filter((c) => String(c.body ?? "").trimStart().startsWith(marker) &&
    (trusted.includes(String(c.association).toUpperCase()) || String(c.user).toLowerCase() === trustedReviewer));
  return found.sort((a, b) => Date.parse(a.updated_at) - Date.parse(b.updated_at)).at(-1);
}

function testReviewComment(body: string, commits: string[]): string[] {
  const out: string[] = [];
  const lines = body.trim().split(/\r?\n/).map((l) => l.trim());
  const count = lines.filter((l) => l)[1];
  const m = count === undefined ? null : /^\*\*AI reviews?: (\d+) findings?\b/i.exec(count);
  if (!m) out.push("Review: the line after the marker is the count, e.g. '**AI review: 3 findings, 2 fixed, 1 noted.**'");
  const expected = m ? Number(m[1]) : -1;
  const rows = lines.filter((l) => /^\|\s*\d+\s*\|/.test(l));
  if (expected >= 0 && rows.length !== expected) out.push(`Review: the count says ${expected} findings, but the table has ${rows.length} rows`);
  for (const row of rows) {
    const cells = row.trim().replace(/^\|+|\|+$/g, "").split(/(?<!\\)\|/).map((c) => c.trim());
    if (cells.length !== 4) { out.push(`Review: row '${row}' needs 4 cells: #, Finding, Verdict, Evidence`); continue; }
    const v = verdictRe.exec(cells[2]);
    if (!v) out.push(`Review: finding ${cells[0]}'s verdict '${cells[2]}' isn't one of: Fixed in <commit>, By design, Noted, Not needed yet, Wrong`);
    else if (v[2] && !commits.some((c) => c.startsWith(v[2]))) out.push(`Review: finding ${cells[0]} is Fixed in ${v[2]}, which isn't a commit on this pull request`);
  }
  const n = wordCount(body);
  if (n > 250) out.push(`Review: ${n} words, over 250`);
  const last = lines[lines.length - 1];
  if (!last.startsWith(robot) || !/\d/.test(last)) out.push(`Review: Last line: ${robot}, then the model and its version`);
  return out;
}

// report: https://docs.github.com/en/rest/checks/runs#list-check-runs-for-a-git-reference
const [pass, fail, skip, wait] = ["✓", "✗", "–", "…"];
const collator = new Intl.Collator("en", { sensitivity: "accent" });
function reportRows(runs: any[], statuses: any[]) {
  const rows = runs.filter((r) => String(r.name).toLowerCase() !== "report").map((r) => ({
    name: r.name, link: r.html_url ?? "",
    mark: r.status !== "completed" ? wait : r.conclusion === "success" ? pass : ["skipped", "neutral"].includes(r.conclusion) ? skip : fail,
  }));
  const groups = new Map<string, any[]>();
  for (const s of statuses) { const k = String(s.context).toLowerCase(); groups.set(k, [...(groups.get(k) ?? []), s]); }
  for (const g of groups.values()) {
    const s = [...g].sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at)).at(-1);
    rows.push({ name: s.context, link: s.target_url ?? "", mark: s.state === "success" ? pass : s.state === "pending" ? wait : fail });
  }
  return rows;
}
const safe = (n: string) => n.replace(/[\\|\[\]()<>@*`_~#!]/g, (c) => `&#${c.charCodeAt(0)};`);
function formatReport(rows: any[], sha: string): string {
  const failed = rows.filter((r) => r.mark === fail), running = rows.filter((r) => r.mark === wait);
  const passed = rows.filter((r) => r.mark === pass), skipped = rows.filter((r) => r.mark === skip);
  let headline = failed.length ? `**${failed.length} check${failed.length > 1 ? "s" : ""} failed: ${failed.map((r) => safe(r.name)).join(", ")}**`
    : running.length ? "**No failures so far**" : `**All ${passed.length} checks pass**`;
  if (running.length) headline += `, ${running.length} still running`;
  if (skipped.length) headline += `, ${skipped.length} skipped`;
  const sorted = [...rows].sort((a, b) => Number(a.mark !== fail) - Number(b.mark !== fail) || collator.compare(a.name, b.name));
  return ["<!-- ci-checks -->", "### Checks", "", `${headline} at \`${sha}\`.`, "", "| | Check |", "| --- | --- |",
    ...sorted.map((r) => `| ${r.mark} | [${safe(r.name)}](${r.link}) |`),
    "", "<sub>Updated when each of ci's workflows finishes, and when a review is posted. Each name links to its run.</sub>"].join("\n");
}

const [dataPath, oldPath] = process.argv.slice(2);
const old = JSON.parse(readFileSync(oldPath, "utf8").replace(/^﻿/, ""));
const prs = JSON.parse(readFileSync(dataPath, "utf8"));
const tally = { review: 0, report: 0, labels: 0 }; const reorder: string[] = []; const diffs: string[] = []; const states: Record<string, number> = {};
for (const pr of prs) {
  const key = `${pr.repo}#${pr.n}`, o = old[key];
  const lines = effectiveLines(pr.files.map((f: any) => `${f.a}\t${f.d}\t${f.f}`));
  let review;
  if (!reviewNeed(pr.labels, pr.base, lines)) review = { state: "success", description: "No review needed", problems: [] as string[] };
  else {
    const r = findReview(pr.comments);
    const problems = r ? [...(Date.parse(r.updated_at) < Date.parse(pr.headDate) ? ["Review: it is older than the latest commit; review the new commits and post or edit the review"] : []), ...testReviewComment(String(r.body), pr.commits)]
      : ["Review: no review posted yet by the owner, a collaborator or the agents; post one starting with <!-- review:ai --> (README, Reviews)"];
    review = problems.length ? { state: "failure", description: `${problems.length} problem(s); see the run`, problems } : { state: "success", description: "Review posted in the format", problems };
  }
  states[`${review.state}`] = (states[review.state] ?? 0) + 1;
  const report = formatReport(reportRows(pr.runs, pr.statuses), pr.sha.slice(0, 7));
  const label = sizeLabel(lines);
  const v = verdict(label, pr.labels.includes("size-exempt"), isRelease(pr.base, pr.head, pr.headRepo, pr.repoFull));
  const remove = pr.labels.filter((l: string) => l.toLowerCase().startsWith("size:") && l.toLowerCase() !== label.toLowerCase());
  if (!v.reviewAi && pr.labels.some((l: string) => l.toLowerCase() === "review:ai")) remove.push("review:ai");
  const labels = { add: [label, ...(v.reviewAi ? ["review:ai"] : [])], remove };
  for (const [k, mine] of [["review", review], ["report", report], ["labels", labels]] as const) {
    const theirs = k === "review" ? { ...o[k], problems: [].concat(o[k].problems ?? []) } : k === "labels" ? { add: [].concat(o[k].add ?? []), remove: [].concat(o[k].remove ?? []) } : o[k];
    if (JSON.stringify(theirs) === JSON.stringify(mine)) tally[k]++;
    else if (k === "report" && [...String(theirs).split("\n")].sort().join("\n") === [...String(mine).split("\n")].sort().join("\n")) {
      reorder.push(key); // same rows, only the order of rows that tie on the sort differs
    } else diffs.push(`${key} ${k}\n  PowerShell: ${JSON.stringify(theirs)}\n  TypeScript: ${JSON.stringify(mine)}`);
  }
}
console.log(`${prs.length} PRs. The same: review status ${tally.review}, report comment ${tally.report}, size labels ${tally.labels}. Review states: ${JSON.stringify(states)}. Same rows, tied rows in another order: ${reorder.length} (${reorder.join(", ")}). Other differences: ${diffs.length}.`);
for (const d of diffs.slice(0, 30)) console.log(d);
process.exit(diffs.length ? 1 : 0);
