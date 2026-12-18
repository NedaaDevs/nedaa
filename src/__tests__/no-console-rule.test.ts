import { spawnSync } from "node:child_process";
import path from "node:path";
import { z } from "zod";

const ROOT = path.resolve(__dirname, "../..");
const RULE = "no-console";
const FIXTURE = 'console.error("fixture");';

const LintOutput = z.array(
  z.object({ messages: z.array(z.object({ ruleId: z.string().nullable(), severity: z.number() })) })
);

it("rejects a new console.error in app code", () => {
  const result = spawnSync(
    path.join(ROOT, "node_modules/.bin/eslint"),
    ["--stdin", "--stdin-filename", "src/app/settings/feedback.tsx", "--format", "json"],
    { cwd: ROOT, input: FIXTURE, encoding: "utf8" }
  );

  expect(result.stderr).toBe("");
  expect(result.status).toBe(1);
  expect(LintOutput.parse(JSON.parse(result.stdout))[0].messages).toContainEqual({
    ruleId: RULE,
    severity: 2,
  });
}, 120_000);
