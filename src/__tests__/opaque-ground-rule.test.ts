import { spawnSync } from "node:child_process";
import path from "node:path";
import { z } from "zod";

const REPO_ROOT = path.resolve(__dirname, "../..");
const RULE = "no-restricted-imports";

const importFrom = (specifier: string) =>
  `import { OpaqueBackground } from "${specifier}";\nexport const Ground = OpaqueBackground;\n`;

const ALIAS = "@/components/ui/background";

type Case = { name: string; file: string; specifier: string; flagged: boolean };

const CASES: Case[] = [
  { name: "a route", file: "src/app/settings/help.tsx", specifier: ALIAS, flagged: true },
  {
    name: "a nested route",
    file: "src/app/umrah/prepare/miqat.tsx",
    specifier: ALIAS,
    flagged: true,
  },
  {
    name: "a route, by the index path",
    file: "src/app/settings/help.tsx",
    specifier: `${ALIAS}/index`,
    flagged: true,
  },
  {
    name: "a route, by a relative path",
    file: "src/app/settings/help.tsx",
    specifier: "../../components/ui/background",
    flagged: true,
  },
  {
    name: "a route, by a relative index path",
    file: "src/app/settings/help.tsx",
    specifier: "../../components/ui/background/index",
    flagged: true,
  },
  {
    name: "a route listed as opaque",
    file: "src/app/settings/alarm-debug.tsx",
    specifier: ALIAS,
    flagged: false,
  },
  {
    name: "a file outside src/app",
    file: "src/components/athkar/CustomAthkarEditor.tsx",
    specifier: ALIAS,
    flagged: false,
  },
  {
    name: "a route importing the sky",
    file: "src/app/settings/help.tsx",
    specifier: "@/components/ui/sky-background",
    flagged: false,
  },
];

// Lints every case in one ESLint process: Jest's VM cannot import() its config.
const LINT_ALL = `
const { ESLint } = require("eslint");
const cases = JSON.parse(require("node:fs").readFileSync(0, "utf8"));
const eslint = new ESLint();
Promise.all(
  cases.map(({ file, source }) =>
    eslint.lintText(source, { filePath: file }).then(([result]) =>
      result.messages.map((message) => message.ruleId)
    )
  )
).then((rules) => console.log(JSON.stringify(rules)));
`;

const LintOutput = z.array(z.array(z.string().nullable()));

const lintAll = (cases: Case[]): (string | null)[][] => {
  const input = JSON.stringify(
    cases.map(({ file, specifier }) => ({ file, source: importFrom(specifier) }))
  );
  const run = spawnSync("node", ["-e", LINT_ALL], { cwd: REPO_ROOT, input, encoding: "utf8" });
  if (!run.stdout) {
    throw new Error(`ESLint gave no output (exit ${run.status}):\n${run.stderr}`);
  }
  return LintOutput.parse(JSON.parse(run.stdout));
};

describe("the opaque ground in routes", () => {
  let rules: (string | null)[][];

  beforeAll(() => {
    rules = lintAll(CASES);
  }, 120_000);

  it.each(CASES.map((testCase, index) => [testCase.name, testCase, index] as const))(
    "%s",
    (_name, { flagged }, index) => {
      expect(rules[index].includes(RULE)).toBe(flagged);
    }
  );
});
