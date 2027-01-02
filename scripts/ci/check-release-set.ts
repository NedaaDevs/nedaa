// Checks the APKs of one release together, then writes their checksums.
// Usage: bun scripts/ci/check-release-set.ts <folder>
// Env: VERSION, RELEASE_CERT_SHA256, APKSIGNER and AAPT2 (tool paths).

import { appendFile, readdir, rm } from "node:fs/promises";
import path from "node:path";
import appJson from "../../app.json";
import { checkReleaseCert, normalizePin } from "./check-release-cert.ts";
import { apkNamesOf, CHECKSUMS_FILE } from "./release-files.ts";

type Badging = {
  readonly packageName: string;
  readonly versionCode: string;
  readonly versionName: string;
};
type ExpectedApp = Pick<Badging, "packageName" | "versionName">;
type NamedCode = readonly [name: string, versionCode: string];
type Inspection = { readonly problems: readonly string[]; readonly code?: NamedCode };

const PACKAGE_LINE = /^package: name='([^']*)' versionCode='([^']*)' versionName='([^']*)'/m;
const POSITIVE_INTEGER = /^[1-9]\d*$/;
const VERSION = /^\d+\.\d+\.\d+$/;

/** Reads `aapt2 dump badging` output. */
export const parseBadging = (output: string): Badging => {
  const match = PACKAGE_LINE.exec(output);
  if (!match) throw new Error("aapt2 printed no package line");
  const [, packageName, versionCode, versionName] = match;
  return { packageName, versionCode, versionName };
};

export const fileProblems = (expected: readonly string[], found: readonly string[]): string[] => [
  ...expected.filter((name) => !found.includes(name)).map((name) => `${name} is missing`),
  ...found
    .filter((name) => name.endsWith(".apk") && !expected.includes(name))
    .map((name) => `${name} is not part of the release`),
];

export const apkProblems = (name: string, badging: Badging, expected: ExpectedApp): string[] => {
  const { packageName, versionCode, versionName } = badging;
  const problems: string[] = [];
  if (packageName !== expected.packageName) {
    problems.push(`${name}: package is ${packageName}, expected ${expected.packageName}`);
  }
  if (versionName !== expected.versionName) {
    problems.push(`${name}: version is ${versionName}, expected ${expected.versionName}`);
  }
  if (!POSITIVE_INTEGER.test(versionCode)) {
    problems.push(`${name}: version code ${versionCode} is not a positive integer`);
  }
  return problems;
};

export const versionCodeProblems = (codes: readonly NamedCode[]): string[] =>
  new Set(codes.map(([, code]) => code)).size > 1
    ? [`Version codes differ: ${codes.map(([name, code]) => `${name} ${code}`).join(", ")}`]
    : [];

const required = (name: string): string => {
  const value = Bun.env[name];
  if (!value) throw new Error(`${name} is not set`);
  return value;
};

const capture = async (command: string[]): Promise<string> => {
  const child = Bun.spawn(command, { stdout: "pipe", stderr: "pipe" });
  const [output, errors, exitCode] = await Promise.all([
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
    child.exited,
  ]);
  if (exitCode !== 0) {
    throw new Error(`${path.basename(command[0])} exited with ${exitCode}: ${errors || output}`);
  }
  return output;
};

const messageOf = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

const checksumLine = async (folder: string, name: string): Promise<string> => {
  const hasher = new Bun.CryptoHasher("sha256");
  for await (const chunk of Bun.file(path.join(folder, name)).stream()) hasher.update(chunk);
  return `${hasher.digest("hex")}  ${name}\n`;
};

const main = async (): Promise<readonly string[]> => {
  const [folder] = Bun.argv.slice(2);
  if (!folder) throw new Error("Pass the folder that holds the APKs");
  const checksums = path.join(folder, CHECKSUMS_FILE);
  await rm(checksums, { force: true });

  // The version becomes part of file names.
  const version = required("VERSION");
  if (!VERSION.test(version)) throw new Error("VERSION must look like 3.0.0");
  const pin = normalizePin(Bun.env.RELEASE_CERT_SHA256);
  const apksigner = required("APKSIGNER");
  const aapt2 = required("AAPT2");
  const expectedApp = { packageName: appJson.expo.android.package, versionName: version };

  const inspect = async (name: string): Promise<Inspection> => {
    const file = path.join(folder, name);
    const [signing, badging] = await Promise.allSettled([
      capture([apksigner, "verify", "--print-certs", file]).then((output) =>
        checkReleaseCert(output, pin)
      ),
      capture([aapt2, "dump", "badging", file]).then(parseBadging),
    ]);
    const failed = [signing, badging]
      .filter((result) => result.status === "rejected")
      .map(({ reason }) => `${name}: ${messageOf(reason)}`);
    if (badging.status === "rejected") return { problems: failed };
    const { versionCode } = badging.value;
    return {
      problems: [...failed, ...apkProblems(name, badging.value, expectedApp)],
      // An invalid code is its own problem, so it is not compared.
      code: POSITIVE_INTEGER.test(versionCode) ? [name, versionCode] : undefined,
    };
  };

  const expected = apkNamesOf(version);
  const found = await readdir(folder);
  const inspections = await Promise.all(
    expected.filter((name) => found.includes(name)).map(inspect)
  );
  const codes = inspections.flatMap(({ code }) => (code ? [code] : []));
  const problems = [
    ...fileProblems(expected, found),
    ...inspections.flatMap((inspection) => inspection.problems),
    ...versionCodeProblems(codes),
  ];
  if (problems.length > 0) return problems;

  const lines = await Promise.all(expected.map((name) => checksumLine(folder, name)));
  await Bun.write(checksums, lines.join(""));

  const summary = `Version ${version}, version code ${codes[0][1]}: all ${expected.length} APKs passed.`;
  console.log(summary);
  const summaryFile = Bun.env.GITHUB_STEP_SUMMARY;
  if (summaryFile) await appendFile(summaryFile, `${summary}\n`);
  return [];
};

if (import.meta.main) {
  const problems = await main().catch((error: unknown) => [messageOf(error)]);
  // One line each: GitHub ends an annotation at the first line break.
  problems.forEach((problem) =>
    console.log(`::error::${problem.trim().replace(/\s*\n\s*/g, " | ")}`)
  );
  if (problems.length > 0) process.exit(1);
}
