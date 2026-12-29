import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { chmod, mkdir, mkdtemp, readdir, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import appJson from "../app.json";
import easJson from "../eas.json";
import packageJson from "../package.json";
import { PlatformType } from "@/enums/app";

const SCRIPT = path.join(import.meta.dir, "build-local.ts");
const VERSION = appJson.expo.version;
const { ANDROID, IOS } = PlatformType;

// The build number is set by answering an EAS prompt through expect.
const testWithPrompt = test.skipIf(Bun.which("expect") === null);

// Stands in for the EAS CLI, with one build number counter per platform.
const FAKE_EAS = `#!/usr/bin/env bun
import { $ } from "bun";
import path from "node:path";
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
const args = Bun.argv.slice(2);
const root = process.env.FAKE_ROOT;
const flag = (name) => args[args.indexOf(name) + 1];
const counter = root + "/counter-" + flag("-p");
appendFileSync(root + "/calls", args.join(" ") + "\\n");
if (args[0] === "build:version:get") {
  if (process.env.FAKE_LOOKUP_FAILS) process.exit(1);
  const key = flag("-p") === "ios" ? "buildNumber" : "versionCode";
  console.log(JSON.stringify({ [key]: readFileSync(counter, "utf8") }));
}
if (args[0] === "build:version:set") {
  process.stdout.write("What version would you like to set? ");
  for await (const line of console) {
    if (!process.env.FAKE_SET_IGNORED) writeFileSync(counter, line.trim());
    break;
  }
  process.exit(0);
}
if (args[0] === "build") {
  const work = process.env.EAS_LOCAL_BUILD_WORKINGDIR;
  const mapping = work + "/build/android/app/build/outputs/mapping/release";
  mkdirSync(mapping, { recursive: true });
  writeFileSync(work + "/keystore", "secret");
  if (process.env.FAKE_HANGS) {
    writeFileSync(root + "/started", work);
    await Bun.sleep(60_000);
  }
  if (process.env.FAKE_BUILD_FAILS === flag("--profile")) process.exit(1);
  const apk = flag("--profile").endsWith("apk");
  if (flag("--profile") === "production") writeFileSync(counter, String(Number(readFileSync(counter, "utf8")) + 1));
  writeFileSync(mapping + "/mapping.txt", flag("--profile"));
  const manifest = apk ? "AndroidManifest.xml" : "base/manifest/AndroidManifest.xml";
  const zip = root + "/zip-" + flag("--profile");
  mkdirSync(path.dirname(zip + "/" + manifest), { recursive: true });
  writeFileSync(zip + "/" + manifest, "x");
  await $\`cd \${zip} && zip -qr \${root}/out.zip . && mv \${root}/out.zip \${flag("--output")}\`;
}
if (args[0] === "submit" && !existsSync(flag("--path"))) process.exit(1);
`;

let root = "";

const start = (args: string[], env: Record<string, string> = {}) =>
  Bun.spawn(["bun", SCRIPT, ...args], {
    cwd: root,
    env: {
      ...process.env,
      PATH: `${root}/bin:${process.env.PATH}`,
      TMPDIR: `${root}/tmp`,
      FAKE_ROOT: root,
      ...env,
    },
    stdout: "pipe",
    stderr: "pipe",
  });

const run = async (args: string[], env: Record<string, string> = {}) => {
  const child = start(args, env);
  const [stderr, exitCode] = await Promise.all([new Response(child.stderr).text(), child.exited]);
  return { stderr, exitCode };
};

const builds = async () => (await readdir(path.join(root, "builds"))).sort();
const workFolders = async () =>
  (await readdir(path.join(root, "tmp"))).filter((name) => name.startsWith("nedaa-"));
const calls = async () => (await Bun.file(path.join(root, "calls")).text()).trim().split("\n");

const setCounters = async (ios: number, android: number) => {
  await writeFile(path.join(root, "counter-ios"), String(ios));
  await writeFile(path.join(root, "counter-android"), String(android));
};
const counters = async () => ({
  ios: await Bun.file(path.join(root, "counter-ios")).text(),
  android: await Bun.file(path.join(root, "counter-android")).text(),
});

beforeEach(async () => {
  root = await realpath(await mkdtemp(path.join(tmpdir(), "build-local-test-")));
  await mkdir(path.join(root, "bin"));
  await mkdir(path.join(root, "tmp"));
  await setCounters(100, 100);
  await writeFile(path.join(root, "bin/eas"), FAKE_EAS);
  await chmod(path.join(root, "bin/eas"), 0o755);
});

afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

describe("file names", () => {
  test("carry the number the build was given", async () => {
    expect((await run([IOS, "production"])).exitCode).toBe(0);
    expect(await builds()).toEqual([`nedaa-${VERSION}-101.ipa`]);
  });

  test("an AAB and an APK with one number keep their own mappings", async () => {
    await run([ANDROID, "production"]);
    await run([ANDROID, "production-apk"]);
    const base = `nedaa-${VERSION}-101`;
    expect(await builds()).toEqual([
      `${base}.aab`,
      `${base}.aab.mapping.txt`,
      `${base}.apk`,
      `${base}.apk.mapping.txt`,
    ]);
    const mapping = (ext: string) =>
      Bun.file(path.join(root, "builds", `${base}.${ext}.mapping.txt`)).text();
    expect(await mapping("aab")).toBe("production");
    expect(await mapping("apk")).toBe("production-apk");
  });
});

describe("shared build number", () => {
  testWithPrompt("one run gives iOS, Google and Huawei the same number", async () => {
    await setCounters(592, 582);
    expect((await run(["all"])).exitCode).toBe(0);
    const base = `nedaa-${VERSION}-593`;
    expect(await builds()).toEqual([
      `${base}-hms.aab`,
      `${base}-hms.aab.mapping.txt`,
      `${base}.aab`,
      `${base}.aab.mapping.txt`,
      `${base}.ipa`,
    ]);
    expect(await counters()).toEqual({ ios: "593", android: "593" });
  });

  testWithPrompt("a single build passes the higher of the two counters", async () => {
    await setCounters(592, 582);
    expect((await run([ANDROID, "production"])).exitCode).toBe(0);
    expect(await builds()).toContain(`nedaa-${VERSION}-593.aab`);
  });

  testWithPrompt("a failed target can be built again with the run's number", async () => {
    await setCounters(592, 582);
    const failed = await run(["all"], { FAKE_BUILD_FAILS: "production-hms" });
    expect(failed.exitCode).not.toBe(0);
    expect(failed.stderr).toContain("android production-hms --number 593");
    expect((await run([ANDROID, "production-hms", "--number", "593"])).exitCode).toBe(0);
    expect(await builds()).toContain(`nedaa-${VERSION}-593-hms.aab`);
    expect(await counters()).toEqual({ ios: "593", android: "593" });
  });

  testWithPrompt("a number EAS did not store stops before the build", async () => {
    await setCounters(592, 582);
    expect((await run(["all"], { FAKE_SET_IGNORED: "1" })).exitCode).not.toBe(0);
    expect(await builds()).toEqual([`nedaa-${VERSION}-593.ipa`]);
  });

  test("a failed number lookup stops before the build", async () => {
    expect((await run([IOS, "production"], { FAKE_LOOKUP_FAILS: "1" })).exitCode).not.toBe(0);
    expect((await calls()).filter((call) => call.startsWith("build -p"))).toEqual([]);
  });

  test.each([["99"], ["0"], ["1.5"], ["abc"]])("refuses --number %s", async (number) => {
    expect((await run([IOS, "production", "--number", number])).exitCode).not.toBe(0);
    expect(await counters()).toEqual({ ios: "100", android: "100" });
  });

  test("an APK for testing takes no new number", async () => {
    expect((await run([ANDROID, "production-apk"])).exitCode).toBe(0);
    expect(await counters()).toEqual({ ios: "100", android: "100" });
  });
});

describe("work folder", () => {
  test("is removed after a failed build", async () => {
    expect(
      (await run([ANDROID, "production"], { FAKE_BUILD_FAILS: "production" })).exitCode
    ).not.toBe(0);
    expect(await workFolders()).toEqual([]);
  });

  test.each(["SIGINT", "SIGTERM", "SIGHUP"] as const)("is removed on %s", async (signal) => {
    const child = start([ANDROID, "production"], { FAKE_HANGS: "1" });
    const started = Bun.file(path.join(root, "started"));
    while (!(await started.exists())) await Bun.sleep(50);
    child.kill(signal);
    expect(await child.exited).not.toBe(0);
    expect(await workFolders()).toEqual([]);
  });
});

describe("submitting", () => {
  test("sends the file that was just built", async () => {
    const result = await run([ANDROID, "production", "--submit", "closed-testing"]);
    expect(result.exitCode).toBe(0);
    expect((await calls()).at(-1)).toBe(
      `submit -p android --profile closed-testing --path builds/nedaa-${VERSION}-101.aab`
    );
  });

  test("submitting several builds at once is refused", async () => {
    expect((await run(["all", "--submit", "internal"])).exitCode).toBe(1);
    expect(await Bun.file(path.join(root, "calls")).exists()).toBe(false);
  });

  test("an unknown submit profile stops before the build", async () => {
    expect((await run([ANDROID, "production", "--submit", "closed"])).exitCode).toBe(1);
    expect(await Bun.file(path.join(root, "calls")).exists()).toBe(false);
  });

  test("no package script submits the newest EAS server build", () => {
    const latest = Object.values(packageJson.scripts).filter((script) =>
      script.includes("--latest")
    );
    expect(latest).toEqual([]);
  });
});

test("every iOS profile names the app's scheme", () => {
  const { development, preview, production } = easJson.build;
  for (const profile of [development, preview, production]) {
    expect(profile).toHaveProperty("ios.scheme", "nedaa");
  }
});
