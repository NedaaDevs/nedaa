import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { chmod, mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import appJson from "../../app.json";
import {
  apkProblems,
  fileProblems,
  parseBadging,
  versionCodeProblems,
} from "./check-release-set.ts";
import { apkNamesOf, CHECKSUMS_FILE } from "./release-files.ts";

const VERSION = "3.1.0";
const PACKAGE = appJson.expo.android.package;
const CERT = "ab".repeat(32);
const OTHER_CERT = "cd".repeat(32);
const NAMES = apkNamesOf(VERSION);
const [GOOGLE, HUAWEI, FOSS] = NAMES;

const badgingLine = (name: string, code: string, version: string): string =>
  `package: name='${name}' versionCode='${code}' versionName='${version}' platformBuildVersionName='17' platformBuildVersionCode='37' compileSdkVersion='37'`;
const certLine = (digest: string): string => `Signer #1 certificate SHA-256 digest: ${digest}`;

describe("apkNamesOf", () => {
  test("names one file per store", () => {
    expect(NAMES).toEqual([
      "nedaa-3.1.0-google.apk",
      "nedaa-3.1.0-huawei.apk",
      "nedaa-3.1.0-foss.apk",
    ]);
  });
});

describe("parseBadging", () => {
  test("reads the app's own fields, not the platform's", () => {
    const output = `${badgingLine(PACKAGE, "612", VERSION)}\nminSdkVersion:'24'\n`;
    expect(parseBadging(output)).toEqual({
      packageName: PACKAGE,
      versionCode: "612",
      versionName: VERSION,
    });
  });

  test("keeps an empty version name", () => {
    expect(parseBadging(badgingLine(PACKAGE, "612", "")).versionName).toBe("");
  });

  test.each(["", "minSdkVersion:'24'", "package: name='dev.nedaa.android'"])(
    "rejects output without the three fields: %j",
    (output) => {
      expect(() => parseBadging(output)).toThrow("no package line");
    }
  );
});

describe("fileProblems", () => {
  test.each([
    ["the exact set", [...NAMES], []],
    ["other file types", [...NAMES, "notes.txt"], []],
    ["a missing APK", [GOOGLE, FOSS], [`${HUAWEI} is missing`]],
    ["an extra APK", [...NAMES, "debug.apk"], ["debug.apk is not part of the release"]],
    [
      "a name from another version",
      [GOOGLE, HUAWEI, "nedaa-3.0.9-foss.apk"],
      [`${FOSS} is missing`, "nedaa-3.0.9-foss.apk is not part of the release"],
    ],
  ])("%s", (_case, found, problems) => {
    expect(fileProblems(NAMES, found)).toEqual(problems);
  });
});

describe("apkProblems", () => {
  const expected = { packageName: PACKAGE, versionName: VERSION };
  const good = { packageName: PACKAGE, versionCode: "612", versionName: VERSION };

  test.each([
    ["a good APK", good, []],
    ["another package", { ...good, packageName: "dev.other" }, ["package is dev.other"]],
    ["another version", { ...good, versionName: "3.0.9" }, ["version is 3.0.9"]],
    ["version code 0", { ...good, versionCode: "0" }, ["version code 0"]],
    ["an empty version code", { ...good, versionCode: "" }, ["version code "]],
    [
      "every fault at once",
      { packageName: "dev.other", versionCode: "-1", versionName: "3.0.9" },
      ["package is dev.other", "version is 3.0.9", "version code -1"],
    ],
  ])("%s", (_case, badging, problems) => {
    const found = apkProblems(GOOGLE, badging, expected);
    expect(found).toHaveLength(problems.length);
    problems.forEach((problem, index) => expect(found[index]).toContain(problem));
  });
});

describe("versionCodeProblems", () => {
  test("accepts one shared code", () => {
    expect(versionCodeProblems(NAMES.map((name) => [name, "612"]))).toEqual([]);
  });

  test("names every file's code when they differ", () => {
    const [problem] = versionCodeProblems([
      [GOOGLE, "612"],
      [HUAWEI, "613"],
      [FOSS, "612"],
    ]);
    expect(problem).toContain(`${GOOGLE} 612, ${HUAWEI} 613, ${FOSS} 612`);
  });
});

type FakeApk = {
  readonly cert?: string;
  readonly code?: string;
  readonly version?: string;
  readonly packageName?: string;
};

describe("command line", () => {
  let root = "";
  let release = "";
  let summary = "";

  // Each fake APK holds the text that the fake tools print for it.
  const addApk = async (name: string, apk: FakeApk = {}): Promise<void> => {
    const { cert = CERT, code = "612", version = VERSION, packageName = PACKAGE } = apk;
    const content = `${badgingLine(packageName, code, version)}\n${certLine(cert)}\n`;
    await Bun.write(path.join(release, name), content);
  };

  const addTool = async (name: string, script: string): Promise<void> => {
    const file = path.join(root, name);
    await Bun.write(file, `#!/bin/sh\ntouch "${path.join(root, "tool-ran")}"\n${script}\n`);
    await chmod(file, 0o755);
  };

  const run = (env: Record<string, string> = {}) => {
    const result = Bun.spawnSync(
      [process.execPath, path.join(import.meta.dir, "check-release-set.ts"), release],
      {
        env: {
          ...process.env,
          VERSION,
          RELEASE_CERT_SHA256: CERT,
          APKSIGNER: path.join(root, "apksigner"),
          AAPT2: path.join(root, "aapt2"),
          GITHUB_STEP_SUMMARY: summary,
          ...env,
        },
      }
    );
    return { exitCode: result.exitCode, output: result.stdout.toString() };
  };

  const toolRan = () => Bun.file(path.join(root, "tool-ran")).exists();
  const checksums = () => Bun.file(path.join(release, CHECKSUMS_FILE));

  beforeEach(async () => {
    root = await mkdtemp(path.join(tmpdir(), "release-set-"));
    release = path.join(root, "release");
    summary = path.join(root, "summary.md");
    await mkdir(release);
    await addTool(
      "apksigner",
      `[ "$1 $2" = "verify --print-certs" ] && grep "certificate" "$3" || { echo "DOES NOT VERIFY" >&2; exit 1; }`
    );
    await addTool("aapt2", `[ "$1 $2" = "dump badging" ] && grep "^package:" "$3"`);
    await Promise.all(NAMES.map((name) => addApk(name)));
  });

  afterEach(() => rm(root, { recursive: true, force: true }));

  test("accepts a good set and writes checksums that verify", async () => {
    expect(run()).toMatchObject({ exitCode: 0 });

    const lines = (await checksums().text()).trimEnd().split("\n");
    expect(lines.map((line) => line.slice(66))).toEqual([...NAMES]);
    const tool = Bun.which("sha256sum")
      ? ["sha256sum", "--check", "--strict"]
      : ["shasum", "-a", "256", "--check", "--strict"];
    expect(Bun.spawnSync([...tool, CHECKSUMS_FILE], { cwd: release }).exitCode).toBe(0);

    const written = await Bun.file(summary).text();
    expect(written).toContain(VERSION);
    expect(written).toContain("612");
  });

  const failures: [string, () => Promise<void>, string][] = [
    ["a missing APK", () => rm(path.join(release, HUAWEI)), `${HUAWEI} is missing`],
    ["a wrong certificate", () => addApk(FOSS, { cert: OTHER_CERT }), "does not match the pin"],
    ["another version name", () => addApk(FOSS, { version: "3.0.9" }), "version is 3.0.9"],
    ["unequal version codes", () => addApk(HUAWEI, { code: "613" }), "Version codes differ"],
    ["an extra APK", () => addApk("extra.apk"), "extra.apk is not part of the release"],
    ["an unsigned APK", () => addApk(GOOGLE).then(() => unsign(GOOGLE)), "DOES NOT VERIFY"],
  ];
  const unsign = async (name: string): Promise<void> => {
    await Bun.write(path.join(release, name), `${badgingLine(PACKAGE, "612", VERSION)}\n`);
  };

  test.each(failures)("stops on %s", async (_case, breakSet, message) => {
    await Bun.write(checksums(), "left by an earlier run\n");
    await breakSet();

    const { exitCode, output } = run();

    expect(exitCode).toBe(1);
    expect(output).toContain(message);
    expect(await checksums().exists()).toBe(false);
  });

  test("reports every failure, one per line", async () => {
    await rm(path.join(release, GOOGLE));
    await addApk(HUAWEI, { cert: OTHER_CERT, version: "3.0.9" });
    await addApk(FOSS, { code: "613" });

    const lines = run().output.trimEnd().split("\n");

    expect(lines).toHaveLength(4);
    lines.forEach((line) => expect(line).toStartWith("::error::"));
  });

  test("reports a bad version code once, not as a difference too", async () => {
    await addApk(FOSS, { code: "0" });
    const lines = run().output.trimEnd().split("\n");
    expect(lines).toEqual([expect.stringContaining(`${FOSS}: version code 0`)]);
  });

  test.each(["../x", "3.1", "v3.1.0", "3.1.0-rc1", "3.1.0/../x", "3.1.0\n"])(
    "stops before any tool runs for the version %j",
    async (version) => {
      const { exitCode, output } = run({ VERSION: version });
      expect(exitCode).toBe(1);
      expect(output).toBe("::error::VERSION must look like 3.0.0\n");
      expect(await toolRan()).toBe(false);
    }
  );

  test("reports a malformed pin once, before any tool runs", async () => {
    const { exitCode, output } = run({ RELEASE_CERT_SHA256: "ab" });
    expect(exitCode).toBe(1);
    expect(output).toBe("::error::RELEASE_CERT_SHA256 is not a SHA-256\n");
    expect(await toolRan()).toBe(false);
  });

  test.each(["VERSION", "RELEASE_CERT_SHA256", "APKSIGNER", "AAPT2"])(
    "stops when %s is empty",
    async (name) => {
      expect(run({ [name]: "" }).exitCode).toBe(1);
      expect(await checksums().exists()).toBe(false);
    }
  );
});
