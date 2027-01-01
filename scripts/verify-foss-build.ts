import path from "node:path";
import {
  findFossDexViolations,
  findFossEntryViolations,
  findFossRawViolations,
} from "./foss-artifact-markers.ts";

const [artifactArgument] = Bun.argv.slice(2);
const projectRoot = path.resolve(import.meta.dir, "..");

const run = async (command: string[], cwd = projectRoot): Promise<void> => {
  const process = Bun.spawn(command, {
    cwd,
    env: { ...Bun.env, BUILD_VARIANT: "foss" },
    stdin: "inherit",
    stdout: "inherit",
    stderr: "inherit",
  });
  const exitCode = await process.exited;
  if (exitCode !== 0) {
    throw new Error(`Command failed (${exitCode}): ${command.join(" ")}`);
  }
};

const capture = async (command: string[]): Promise<Uint8Array> => {
  const process = Bun.spawn(command, {
    cwd: projectRoot,
    stdin: "ignore",
    stdout: "pipe",
    stderr: "inherit",
  });
  const output = new Uint8Array(await new Response(process.stdout).arrayBuffer());
  const exitCode = await process.exited;
  if (exitCode !== 0) {
    throw new Error(`Command failed (${exitCode}): ${command.join(" ")}`);
  }
  return output;
};

const isDex = (entry: string): boolean => entry.endsWith(".dex");
const isManifest = (entry: string): boolean => entry.endsWith("AndroidManifest.xml");

console.log("Verifying the FOSS release dependency graph...");
await run(["./gradlew", ":app:verifyFossReleaseDependencies"], path.join(projectRoot, "android"));

if (!artifactArgument) {
  console.log("FOSS dependency graph passed. Pass an APK or AAB path to verify the package too.");
  process.exit(0);
}

const artifactPath = path.resolve(projectRoot, artifactArgument);
if (!(await Bun.file(artifactPath).exists())) {
  throw new Error(`Artifact not found: ${artifactPath}`);
}

const archiveEntries = new TextDecoder()
  .decode(await capture(["unzip", "-Z1", artifactPath]))
  .split("\n")
  .filter(Boolean);
const entriesToScan = archiveEntries.filter(
  (entry) => isDex(entry) || isManifest(entry) || entry.endsWith("/dependencies.pb")
);

if (!entriesToScan.some(isDex) || !entriesToScan.some(isManifest)) {
  throw new Error("The artifact lacks a DEX entry or a manifest to inspect");
}

const violations = findFossEntryViolations(archiveEntries).map((entry) => `${entry}: file name`);

for (const entry of entriesToScan) {
  const content = await capture(["unzip", "-p", artifactPath, entry]);
  if (content.length === 0) throw new Error(`Empty archive entry: ${entry}`);
  const markers = isDex(entry) ? findFossDexViolations(content) : findFossRawViolations(content);
  violations.push(...markers.map((marker) => `${entry}: ${marker}`));
}

if (violations.length > 0) {
  throw new Error(
    `FOSS artifact contains forbidden Google or Huawei markers:\n - ${violations.join("\n - ")}`
  );
}

console.log(`FOSS dependency graph and artifact passed: ${artifactPath}`);
