import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

// The audio engine is the one file that knows the player library: the app
// talks to the engine, so a library change stays inside it.

const REPO_ROOT = path.resolve(__dirname, "../..");
const ESLINT_BIN = path.join(REPO_ROOT, "node_modules/.bin/eslint");
const LIBRARY = "react-native-nitro-player";
const ALLOWED = new Set([
  "src/services/audio/audioEngine.ts",
  "src/services/audio/__tests__/audioEngine.test.ts",
]);
const SOURCE = /\.(ts|tsx|js|jsx)$/;
// An import, export, require, import() or jest.mock of the library or a path.
const USES_LIBRARY = new RegExp(
  String.raw`(?:from\s*|require\(\s*|import\(\s*|jest\.(?:mock|requireActual)\(\s*|^\s*import\s*)` +
    String.raw`["']${LIBRARY}(?:/[^"']*)?["']`,
  "m"
);

// Native code, dependencies and tool state; everything else is scanned,
// scripts, plugins, mocks and the jest setup included.
const SKIPPED = new Set(["node_modules", "ios", "android", ".git", ".claude"]);

const sourceFiles = (dir: string): string[] =>
  readdirSync(path.join(REPO_ROOT, dir), { withFileTypes: true }).flatMap((entry) => {
    const relative = path.join(dir, entry.name);
    if (entry.isDirectory()) return SKIPPED.has(entry.name) ? [] : sourceFiles(relative);
    return SOURCE.test(entry.name) ? [relative] : [];
  });

type LintMessage = { ruleId: string | null };

// ESLint loads its config with import(), which Jest's VM cannot run.
const restrictedImports = (filename: string, source: string): number => {
  let output: string;
  try {
    output = execFileSync(
      ESLINT_BIN,
      ["--stdin", "--stdin-filename", filename, "--format", "json"],
      {
        cwd: REPO_ROOT,
        input: source,
        encoding: "utf8",
        stdio: ["pipe", "pipe", "ignore"],
      }
    );
  } catch (error) {
    // ESLint exits 1 when it reports errors; its JSON is still on stdout.
    output = String((error as { stdout?: string }).stdout ?? "[]");
  }
  const [result] = JSON.parse(output) as [{ messages: LintMessage[] }];
  return result.messages.filter((message) => message.ruleId === "no-restricted-imports").length;
};

describe("the audio engine boundary", () => {
  it("leaves the player library to the engine and its test", () => {
    const users = sourceFiles("").filter((file) =>
      USES_LIBRARY.test(readFileSync(path.join(REPO_ROOT, file), "utf8"))
    );
    expect(users.sort()).toEqual([...ALLOWED].sort());
  });

  it.each([
    // A .js path: the type-aware .ts pass cannot parse a file not on disk.
    ["an app file", "src/services/__boundary.js", 2],
    ["a local module", "modules/expo-widget/src/__boundary.ts", 2],
    ["the engine", "src/services/audio/audioEngine.ts", 0],
  ])(
    "lint flags the library in %s",
    (_, filename, expected) => {
      const source = [
        `import { TrackPlayer } from "${LIBRARY}";`,
        `import { PlayerQueue } from "${LIBRARY}/mock";`,
        "export { TrackPlayer, PlayerQueue };",
      ].join("\n");
      expect(restrictedImports(filename, source)).toBe(expected);
    },
    60_000
  );

  it("keeps the local-module alias rule beside it", () => {
    const filename = "modules/expo-widget/src/__boundary.ts";
    expect(restrictedImports(filename, 'import a from "@/a";\nexport { a };')).toBe(1);
  }, 60_000);
});
