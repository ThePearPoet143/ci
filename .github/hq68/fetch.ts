// HQ-68 test: download, read-only, what the review, report and size steps read for every PR.
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";

const gh = (path: string, jq: string) =>
  execFileSync("gh", ["api", "--paginate", path, "--jq", jq], { encoding: "utf8", maxBuffer: 1 << 28 })
    .split("\n").filter((l) => l.trim()).map((l) => JSON.parse(l));
const out: unknown[] = [];
for (const r of ["ci", "ci-sandbox", "fleet"]) {
  const repo = `ThePearPoet143/${r}`;
  for (const p of gh(`repos/${repo}/pulls?state=all&per_page=100`, ".[] | {n: .number, base: .base.ref, head: .head.ref, sha: .head.sha, headRepo: (.head.repo.full_name // \"\"), labels: [.labels[].name]}")) {
    const files = gh(`repos/${repo}/pulls/${p.n}/files?per_page=100`, ".[] | {a: .additions, d: .deletions, f: .filename}");
    const commits = gh(`repos/${repo}/pulls/${p.n}/commits?per_page=100`, ".[] | {sha, date: .commit.committer.date}");
    const comments = gh(`repos/${repo}/issues/${p.n}/comments?per_page=100`, ".[] | {body, updated_at, user: .user.login, association: .author_association}");
    const runs = gh(`repos/${repo}/commits/${p.sha}/check-runs?per_page=100`, ".check_runs[] | {name, status, conclusion, html_url}");
    const statuses = gh(`repos/${repo}/commits/${p.sha}/statuses?per_page=100`, ".[] | {context, state, target_url, created_at}");
    const headDate = commits.find((c) => c.sha === p.sha)?.date ?? "";
    out.push({ repo: r, repoFull: repo, ...p, files, commits: commits.map((c) => c.sha), headDate, comments, runs, statuses });
  }
}
writeFileSync("data.json", JSON.stringify(out));
console.log(`Read ${out.length} PRs.`);
