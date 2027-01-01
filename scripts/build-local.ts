import { $ } from "bun";
import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { rm } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import path from "node:path";
import { parseArgs } from "node:util";
import appJson from "../app.json";
import easJson from "../eas.json";
import { PlatformType, type PlatformTypeValue } from "@/enums/app";
import { androidArtifactOf } from "./android-artifact.ts";
import { isStoreProfile, prepareBuildNumber, readBuildNumber } from "./build-number.ts";

type Target = { platform: PlatformTypeValue; profile: string };

const ALL = "all";
const ALL_TARGETS: readonly Target[] = [
  { platform: PlatformType.IOS, profile: "production" },
  { platform: PlatformType.ANDROID, profile: "production" },
  { platform: PlatformType.ANDROID, profile: "production-hms" },
];
/** File-name endings of the profiles that build a variant other than gms. */
const VARIANT_SUFFIXES = ["-hms", "-foss"] as const;
const STOP_SIGNALS = ["SIGINT", "SIGTERM", "SIGHUP"] as const;
const USAGE = `Usage: bun scripts/build-local.ts <ios|android> [profile] [--number <n>] [--submit <submit profile>]
       bun scripts/build-local.ts all [--number <n>]`;

const stopWith = (message: string): never => {
  console.error(message);
  process.exit(1);
};

const { positionals, values } = parseArgs({
  args: Bun.argv.slice(2),
  options: { number: { type: "string" }, submit: { type: "string" } },
  allowPositionals: true,
});
const submitProfile = values.submit;

const targetsOf = ([name, profile = "production"]: string[]): readonly Target[] => {
  if (name === ALL) return ALL_TARGETS;
  const platform = Object.values(PlatformType).find((value) => value === name);
  return platform ? [{ platform, profile }] : stopWith(USAGE);
};
const targets = targetsOf(positionals);

if (submitProfile !== undefined) {
  if (targets.length > 1) stopWith("--submit takes one build at a time.");
  if (!Object.hasOwn(easJson.submit, submitProfile)) {
    stopWith(
      `Unknown submit profile "${submitProfile}". eas.json has: ${Object.keys(easJson.submit).join(", ")}`
    );
  }
}

/** One number for the whole run: the next one free on both platforms. */
const sharedNumber = async (): Promise<number> => {
  const [ios, android] = await Promise.all([
    readBuildNumber(PlatformType.IOS, "production"),
    readBuildNumber(PlatformType.ANDROID, "production"),
  ]);
  if (values.number === undefined) return Math.max(ios, android) + 1;

  const counters = { [PlatformType.IOS]: ios, [PlatformType.ANDROID]: android };
  const lowest = Math.max(...targets.map(({ platform }) => counters[platform]));
  const number = Number(values.number);
  if (!Number.isInteger(number) || number < lowest) {
    return stopWith(`--number must be a whole number, ${lowest} or higher.`);
  }
  return number;
};

let stopped = false;

const runBuild = async (
  { platform, profile }: Target,
  workingDir: string,
  rawOutput: string
): Promise<void> => {
  const build = Bun.spawn(
    [
      ...["eas", "build", "-p", platform, "--profile", profile],
      ...["--local", "--non-interactive", "--output", rawOutput],
    ],
    {
      // EAS deletes its working dir after a build, and R8's mapping with it.
      env: {
        ...process.env,
        EAS_LOCAL_BUILD_WORKINGDIR: workingDir,
        EAS_LOCAL_BUILD_SKIP_CLEANUP: "1",
      },
      stdio: ["inherit", "inherit", "inherit"],
    }
  );
  const stopBuild = () => build.kill("SIGINT");
  STOP_SIGNALS.forEach((signal) => process.on(signal, stopBuild));
  const exitCode = await build.exited;
  STOP_SIGNALS.forEach((signal) => process.off(signal, stopBuild));
  if (exitCode !== 0) throw new Error(`eas build stopped with code ${exitCode}`);
};

/** Endings of the files kept beside a build. */
const DECODING_FILE = {
  JS_MAP: ".js.map",
  SYMBOLS: ".dSYMs.zip",
  R8_MAPPING: ".mapping.txt",
} as const;

const JS_SOURCE_MAP = {
  [PlatformType.IOS]: "build/ios/main.jsbundle.map",
  [PlatformType.ANDROID]:
    "build/android/app/build/generated/sourcemaps/react/release/index.android.bundle.map",
} as const;

const APP = "nedaa.app";

/** Names one compiled binary, and the symbols made with it. */
const uuidOf = async (file: string): Promise<string | undefined> =>
  (await $`dwarfdump --uuid ${file}`.nothrow().quiet().text()).match(/^UUID: (\S+)/)?.[1];

/** The Xcode archive the IPA was exported from: its symbols carry the UUID of the IPA's binary. */
const archiveOf = async (
  ipa: string,
  workingDir: string,
  startedAt: number
): Promise<string | undefined> => {
  const root = path.join(homedir(), "Library/Developer/Xcode/Archives");
  if (!existsSync(root)) return undefined;
  const binary = path.join(workingDir, "ipa-binary");
  await $`unzip -p ${ipa} Payload/${APP}/nedaa > ${binary}`.nothrow().quiet();
  const uuid = await uuidOf(binary);
  if (uuid === undefined) return undefined;

  const lists = new Bun.Glob("*/*.xcarchive/Info.plist").scan({ cwd: root, absolute: true });
  for await (const list of lists) {
    if (Bun.file(list).lastModified < startedAt) continue;
    const archive = path.dirname(list);
    if ((await uuidOf(path.join(archive, "dSYMs", `${APP}.dSYM`))) === uuid) return archive;
  }
  return undefined;
};

/** The build is good without these files, so one it cannot save only warns. */
const saveDecodingFiles = async (
  platform: PlatformTypeValue,
  workingDir: string,
  output: string,
  startedAt: number
): Promise<void> => {
  const sourceMap = path.join(workingDir, JS_SOURCE_MAP[platform]);
  const savedMap = `${output}${DECODING_FILE.JS_MAP}`;
  if ((await $`cp ${sourceMap} ${savedMap}`.nothrow()).exitCode !== 0) {
    await rm(savedMap, { force: true });
    console.warn(`WARNING: No source map for ${output}; its JavaScript crashes stay encoded`);
  }

  if (platform !== PlatformType.IOS) return;
  const archive = await archiveOf(output, workingDir, startedAt);
  const savedSymbols = `${output}${DECODING_FILE.SYMBOLS}`;
  const symbolsSaved =
    archive !== undefined &&
    (await $`ditto -c -k --keepParent ${archive}/dSYMs ${savedSymbols}`.nothrow()).exitCode === 0;
  if (!symbolsSaved) {
    await rm(savedSymbols, { force: true });
    console.warn(`WARNING: No debug symbols for ${output}; its native crashes stay encoded`);
  }
};

const saveBuild = async (
  { platform, profile }: Target,
  number: number,
  workingDir: string,
  rawOutput: string,
  startedAt: number
): Promise<string> => {
  const ext = platform === PlatformType.IOS ? "ipa" : await androidArtifactOf(rawOutput);
  const suffix = VARIANT_SUFFIXES.find((ending) => profile.includes(ending.slice(1))) ?? "";
  const output = path.join("builds", `nedaa-${appJson.expo.version}-${number}${suffix}.${ext}`);

  await $`mkdir -p builds`;
  await $`mv ${rawOutput} ${output}`;
  // A build saved before under this name leaves files that do not decode this one.
  const oldFiles = Object.values(DECODING_FILE).map((ending) => `${output}${ending}`);
  await Promise.all(oldFiles.map((file) => rm(file, { force: true })));
  if (platform === PlatformType.ANDROID) {
    const mapping = path.join(
      workingDir,
      "build/android/app/build/outputs/mapping/release/mapping.txt"
    );
    if (!(await Bun.file(mapping).exists())) {
      throw new Error(`No R8 mapping at ${mapping}; ${output} cannot be deobfuscated`);
    }
    const savedMapping = `${output}${DECODING_FILE.R8_MAPPING}`;
    await $`cp ${mapping} ${savedMapping}`;
    console.log(`Mapping: ${savedMapping}`);
  }
  await saveDecodingFiles(platform, workingDir, output, startedAt);
  return output;
};

const buildTarget = async (target: Target, number: number): Promise<string> => {
  // Holds the keystore and its passwords while a build runs.
  const workingDir = path.join(tmpdir(), `nedaa-eas-${randomUUID()}`);
  // EAS picks the Android format per profile; the file is named once built.
  const rawOutput = path.join(tmpdir(), `nedaa-build-${randomUUID()}`);
  // Without a handler a signal ends this process before its cleanup runs.
  const onStopSignal = () => {
    stopped = true;
  };
  STOP_SIGNALS.forEach((signal) => process.on(signal, onStopSignal));
  const startedAt = Date.now();
  try {
    await runBuild(target, workingDir, rawOutput);
    return await saveBuild(target, number, workingDir, rawOutput, startedAt);
  } finally {
    // A stopped build can still be writing here for a moment.
    const removal = { recursive: true, force: true, maxRetries: 5, retryDelay: 500 };
    await Promise.all([rm(workingDir, removal), rm(rawOutput, removal)]);
    STOP_SIGNALS.forEach((signal) => process.off(signal, onStopSignal));
  }
};

const numberFor = async ({ platform, profile }: Target): Promise<number> => {
  if (isStoreProfile(profile)) return sharedNumber();
  if (values.number !== undefined) return stopWith("--number is for store builds.");
  return readBuildNumber(platform, profile);
};

const number = await numberFor(targets[0]);
let output = "";
for (const [index, target] of targets.entries()) {
  const { platform, profile } = target;
  console.log(`Building ${platform} (${profile}), build ${number}`);
  try {
    if (isStoreProfile(profile)) await prepareBuildNumber(platform, profile, number);
    output = await buildTarget(target, number);
  } catch (error) {
    if (isStoreProfile(profile)) {
      console.error(`Not built. To build with the same number:`);
      targets
        .slice(index)
        .forEach((left) =>
          console.error(
            `  bun scripts/build-local.ts ${left.platform} ${left.profile} --number ${number}`
          )
        );
    }
    throw error;
  }
  console.log(`Done: ${output}`);
  if (stopped) process.exit(1);
}

if (submitProfile !== undefined) {
  const submit = Bun.spawn(
    ["eas", "submit", "-p", targets[0].platform, "--profile", submitProfile, "--path", output],
    { stdio: ["inherit", "inherit", "inherit"] }
  );
  process.exitCode = await submit.exited;
}
