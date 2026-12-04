// HQ-68 test: the text check as a node24 JavaScript action whose entry file is TypeScript.
import { readFileSync } from "node:fs";
import { check } from "../text-check-ts/text-check.ts";

const event = JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH ?? "", "utf8"));
const pr = event.pull_request ?? {};
console.log(`Node ${process.version}`);
const problems = check(pr.title ?? "", pr.body ?? "", process.env["INPUT_ISSUE-PREFIX"] ?? "", pr.base?.ref ?? "");
if (problems.length === 0) console.log("Text check: passes.");
for (const p of problems) console.log(`Text check: ${p}`);
process.exitCode = problems.length ? 1 : 0;
