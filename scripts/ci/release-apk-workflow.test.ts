// Runs the shell of release-apk.yml as written, with a fake gh on PATH.
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { chmod, cp, mkdir, mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { apkNamesOf, CHECKSUMS_FILE, RELEASE_STORE } from "./release-files.ts";

type Step = {
  readonly name: string;
  readonly if?: string;
  readonly run?: string;
  readonly uses?: string;
  readonly with?: Readonly<Record<string, string | boolean>>;
  readonly "working-directory"?: string;
  readonly env?: Readonly<Record<string, string>>;
};
type Job = {
  readonly needs?: string | readonly string[];
  readonly environment?: string;
  readonly permissions?: Readonly<Record<string, string>>;
  readonly env?: Readonly<Record<string, string>>;
  readonly strategy?: { readonly matrix: { readonly include: readonly Record<string, string>[] } };
  readonly steps: readonly Step[];
};
type Workflow = {
  readonly on: Readonly<Record<string, unknown>>;
  readonly permissions: Readonly<Record<string, string>>;
  readonly env?: Readonly<Record<string, string>>;
  readonly jobs: Readonly<Record<"tag" | "build" | "verify" | "draft", Job>>;
};

const ROOT = path.resolve(import.meta.dir, "../..");
const source = await Bun.file(path.join(ROOT, ".github/workflows/release-apk.yml")).text();
const workflow = Bun.YAML.parse(source) as Workflow;
const { tag, build, verify, draft } = workflow.jobs;

const stepOf = (job: Job, name: string): Step => {
  const step = job.steps.find((candidate) => candidate.name === name);
  if (!step?.run) throw new Error(`release-apk.yml has no shell step "${name}"`);
  return step;
};

const VERSION = "3.1.0";
const TAG = `v${VERSION}`;
const COMMIT = "1".repeat(40);
const APKS = apkNamesOf(VERSION);
const FILES = [...APKS, CHECKSUMS_FILE].toSorted();

type Release = {
  readonly tag_name: string;
  readonly draft: boolean;
  readonly prerelease: boolean;
  readonly body: string;
};
const RELEASE = {
  DRAFT: { tag_name: TAG, draft: true, prerelease: false, body: "Owner's notes" },
  PUBLISHED: { tag_name: TAG, draft: false, prerelease: false, body: "Live" },
  OTHER: { tag_name: "v3.0.0", draft: false, prerelease: false, body: "Older" },
} as const satisfies Record<string, Release>;

// Keeps releases in releases.json and the assets of TAG in assets/.
const FAKE_GH = `#!/bin/bash
set -eo pipefail
cd "$FAKE_GH_STATE"
echo "$*" >> calls.log
command="$1 $2"
# The arguments after "release <command> <tag>" that are not flags.
files() { shift 3; for arg in "$@"; do [[ "$arg" == -* ]] || echo "$arg"; done; }
edit() { jq --arg tag "$TAG" "$@" releases.json > next.json && mv next.json releases.json; }
case "$command" in
  "api repos/$GITHUB_REPOSITORY/commits/tags/"*)
    [ -f "tags/\${2##*/}" ] || { echo '{"message":"No commit found"}'; exit 1; }
    cat "tags/\${2##*/}" ;;
  "api --paginate")
    [ ! -f api-down ] || { echo "HTTP 502" >&2; exit 1; }
    jq -r "$5" releases.json ;;
  "api -H") cat app.json ;;
  "release create")
    draft=false; prerelease=false; notes=""
    while [ $# -gt 0 ]; do
      case "$1" in
        --draft) draft=true ;;
        --prerelease) prerelease=true ;;
        --notes-file) notes="$(cat "$FAKE_GH_CWD/$2")"; shift ;;
      esac
      shift
    done
    edit --argjson draft "$draft" --argjson pre "$prerelease" --arg notes "$notes" \\
      '. + [{tag_name: $tag, draft: $draft, prerelease: $pre, body: $notes}]' ;;
  "release edit")
    for arg in "$@"; do
      [[ "$arg" != --prerelease=* ]] || edit --argjson pre "\${arg#--prerelease=}" \\
        'map(if .tag_name == $tag then .prerelease = $pre else . end)'
    done ;;
  "release view") jq -r --arg tag "$TAG" '.[] | select(.tag_name == $tag)
    | {isDraft: .draft, url: "https://example.test/draft"}' releases.json | jq -r "$7" ;;
  "release upload")
    for file in $(files "$@"); do
      [ "$(basename "$file")" != "$(cat fail-upload 2>/dev/null)" ] || exit 1
      cp "$FAKE_GH_CWD/$file" assets/
    done
    [ ! -f corrupt ] || echo damaged >> "assets/$(cat corrupt)"
    [ ! -f swap ] || (cd assets && echo other > "$(cat ../swap)" && sha256sum *.apk > checksums.txt) ;;
  "release download") cp assets/* "$FAKE_GH_CWD/$5/" ;;
  "release delete-asset") rm "assets/$(files "$@")" ;;
  "release delete") edit 'map(select(.tag_name != $tag))'; rm -f assets/* ;;
  *) echo "fake gh does not know: $*" >&2; exit 64 ;;
esac
# Someone else publishes the draft right after this command.
if [ "$command" = "$(cat publish-after 2>/dev/null)" ]; then
  edit 'map(if .tag_name == $tag then .draft = false else . end)'
fi
`;

let root = "";
let state = "";
let workspace = "";

const inState = (name: string): string => path.join(state, name);
const setReleases = (...releases: readonly Release[]) =>
  Bun.write(inState("releases.json"), JSON.stringify(releases));
const releases = (): Promise<Release[]> => Bun.file(inState("releases.json")).json();
const assets = async () => (await readdir(inState("assets"))).toSorted();
const calls = async () =>
  (await Bun.file(inState("calls.log")).exists()) ? Bun.file(inState("calls.log")).text() : "";
const outputFile = (name: string) => Bun.file(path.join(root, name)).text();

const runStep = (job: Job, name: string, env: Readonly<Record<string, string>> = {}) => {
  const { run = "", "working-directory": folder = "." } = stepOf(job, name);
  const result = Bun.spawnSync(["bash", "--noprofile", "--norc", "-eo", "pipefail", "-c", run], {
    cwd: path.join(workspace, folder),
    env: {
      ...process.env,
      PATH: `${path.join(root, "bin")}:${process.env.PATH}`,
      FAKE_GH_STATE: state,
      FAKE_GH_CWD: workspace,
      GITHUB_REPOSITORY: "example/app",
      GITHUB_OUTPUT: path.join(root, "output"),
      GITHUB_STEP_SUMMARY: path.join(root, "summary"),
      RUNNER_TEMP: root,
      TAG,
      VERSION,
      COMMIT,
      ...env,
    },
  });
  return { exitCode: result.exitCode, output: `${result.stdout}${result.stderr}` };
};

beforeEach(async () => {
  root = await mkdtemp(path.join(tmpdir(), "release-apk-"));
  state = path.join(root, "state");
  workspace = path.join(root, "workspace");
  await Promise.all([
    mkdir(inState("assets"), { recursive: true }),
    mkdir(path.join(workspace, "release"), { recursive: true }),
    Bun.write(path.join(root, "bin/gh"), FAKE_GH),
    Bun.write(inState(`tags/${TAG}`), `${COMMIT}\n`),
    Bun.write(inState("app.json"), JSON.stringify({ expo: { version: VERSION } })),
    Bun.write(path.join(root, "output"), ""),
    Bun.write(path.join(root, "summary"), ""),
    setReleases(RELEASE.OTHER),
  ]);
  await chmod(path.join(root, "bin/gh"), 0o755);
});

afterEach(() => rm(root, { recursive: true, force: true }));

describe("structure", () => {
  test("starts by hand only", () => {
    expect(Object.keys(workflow.on)).toEqual(["workflow_dispatch"]);
  });

  test("lets only the draft job write", () => {
    expect(workflow.permissions).toEqual({ contents: "read" });
    expect([tag.permissions, build.permissions, verify.permissions]).toEqual(
      Array(3).fill(undefined)
    );
    expect(draft.permissions).toEqual({ contents: "write" });
  });

  test("runs each job only after the checks before it", () => {
    expect(build.needs).toBe("tag");
    expect(verify.needs).toEqual(["tag", "build"]);
    expect(draft.needs).toEqual(["tag", "verify"]);
  });

  test("gates only the build job with the release environment", () => {
    expect(build.environment).toBe("release");
    expect([tag.environment, verify.environment, draft.environment]).toEqual(
      Array(3).fill(undefined)
    );
  });

  test("builds one APK per store, named as the release check expects", () => {
    expect(build.strategy?.matrix.include).toEqual([
      { variant: "gms", profile: "production-apk", store: RELEASE_STORE.GOOGLE },
      { variant: "hms", profile: "production-hms-apk", store: RELEASE_STORE.HUAWEI },
      { variant: "foss", profile: "production-foss-apk", store: RELEASE_STORE.FOSS },
    ]);
    const names = Object.values(RELEASE_STORE).map((store) =>
      build.env?.APK.replace("${{ needs.tag.outputs.version }}", VERSION).replace(
        "${{ matrix.store }}",
        store
      )
    );
    expect(names).toEqual(APKS.map((name) => `release/${name}`));
  });

  test("gives the AppGallery config to one step of the hms row", () => {
    const mention = "secrets.AGCONNECT_SERVICES_JSON";
    expect(source.split(mention)).toHaveLength(2);
    const step = build.steps.find(({ env }) =>
      Object.values(env ?? {})
        .join()
        .includes(mention)
    );
    expect(step?.if).toBe("matrix.variant == 'hms'");
  });

  test("installs the build's dependencies without a cache or the tag's own actions", () => {
    const actions = build.steps.map(({ uses }) => uses ?? "");
    expect(actions.filter((uses) => /^\.|^actions\/cache/.test(uses))).toEqual([]);
    const bun = build.steps.find(({ uses }) => uses?.startsWith("oven-sh/setup-bun@"));
    expect(bun?.with).toEqual({ "bun-version-file": ".bun-version", "no-cache": true });
    expect(build.steps.map(({ run }) => run)).toContain("bun install --frozen-lockfile");
  });

  test("adds the workflow's own checker after the build has read the tag's files", () => {
    const names = build.steps.map(({ name }) => name);
    const checkout = names.indexOf("Check out the checker");
    expect(build.steps[checkout]?.with).toEqual({
      ref: "${{ github.sha }}",
      path: "checker",
      "sparse-checkout": "scripts/ci",
      "persist-credentials": false,
    });
    expect(checkout).toBeWithin(
      names.indexOf("Build") + 1,
      names.indexOf("Check the signing certificate")
    );
  });

  test("checks each APK before its upload", () => {
    const names = build.steps.map(({ name }) => name);
    const upload = names.indexOf("Upload the APK");
    expect(names.indexOf("Check the signing certificate")).toBeWithin(0, upload);
    expect(names.indexOf("Check the foss APK")).toBeWithin(0, upload);
    expect(names.indexOf("Check the huawei APK")).toBeWithin(0, upload);
  });

  test("runs each library check on its own variant only", () => {
    const checks = build.steps.filter(({ name }) =>
      /^Check the (foss|huawei) APK$/.test(name ?? "")
    );
    expect(checks.map((step) => [step.if, step.run])).toEqual([
      ["matrix.variant == 'foss'", 'bun scripts/verify-foss-build.ts "$APK"'],
      ["matrix.variant == 'hms'", 'bun scripts/verify-hms-build.ts "$APK"'],
    ]);
  });

  test("passes no expression into shell text", () => {
    const shells = Object.values(workflow.jobs).flatMap(({ steps }) => steps.map(({ run }) => run));
    expect(shells.filter((shell) => shell?.includes("${{"))).toEqual([]);
  });

  test("never publishes", () => {
    expect(source).not.toMatch(/--draft=false|draft=false|"draft": *false/);
  });
});

describe("tag job", () => {
  const [{ name: firstStep }] = tag.steps;
  const HEX_PAIRS = Array<string>(32).fill("AB");

  test.each(["", "  ", "ab", "12".repeat(20), "zz".repeat(32), `${"ab".repeat(32)}0`])(
    "stops first for the certificate pin %j",
    (pin) => {
      expect(runStep(tag, firstStep, { RELEASE_CERT_SHA256: pin }).exitCode).toBe(1);
    }
  );

  test.each([HEX_PAIRS.join(""), HEX_PAIRS.join(":"), ` ${HEX_PAIRS.join(" ").toLowerCase()}\n`])(
    "accepts the certificate pin %j",
    (pin) => {
      expect(runStep(tag, firstStep, { RELEASE_CERT_SHA256: pin }).exitCode).toBe(0);
    }
  );

  const check = (env: Readonly<Record<string, string>> = {}) => runStep(tag, "Check the tag", env);

  test("accepts a new tag and passes its facts on", async () => {
    expect(check()).toMatchObject({ exitCode: 0 });
    expect(await outputFile("output")).toBe(`tag=${TAG}\nversion=${VERSION}\ncommit=${COMMIT}\n`);
  });

  test.each(["3.1.0", "v3.1", "v3.1.0-rc1", "v3.1.0\nx=1", "v3.1.0;id", "$(id)", ""])(
    "rejects the tag %j before any request",
    async (badTag) => {
      const { exitCode, output } = check({ TAG: badTag });
      expect(exitCode).toBe(1);
      expect(output).toContain("must look like v3.0.0");
      expect(await calls()).toBe("");
    }
  );

  test("rejects a tag that is not in the repository", () => {
    const { exitCode, output } = check({ TAG: "v9.9.9" });
    expect(exitCode).toBe(1);
    expect(output).toContain("v9.9.9 is not a tag");
  });

  test("rejects a tag that differs from app.json", async () => {
    await Bun.write(inState("app.json"), JSON.stringify({ expo: { version: "3.0.9" } }));
    const { exitCode, output } = check();
    expect(exitCode).toBe(1);
    expect(output).toContain("app.json is 3.0.9");
  });

  test("rejects a tag that has a published release", async () => {
    await setReleases(RELEASE.OTHER, RELEASE.PUBLISHED);
    const { exitCode, output } = check();
    expect(exitCode).toBe(1);
    expect(output).toContain("already published");
  });

  test("accepts a tag that has a draft", async () => {
    await setReleases(RELEASE.DRAFT);
    expect(check().exitCode).toBe(0);
  });

  test("stops when the releases cannot be read", async () => {
    await Bun.write(inState("api-down"), "");
    expect(check().exitCode).not.toBe(0);
    expect(await outputFile("output")).toBe("");
  });
});

describe("build job", () => {
  const check = (version: string, commit: string) => {
    Bun.spawnSync(["git", "init", "-q"], { cwd: workspace });
    const git = ["git", "-c", "user.name=t", "-c", "user.email=t@example.test"];
    const hooks = ["-c", "core.hooksPath=/dev/null", "-c", "commit.gpgsign=false"];
    Bun.spawnSync([...git, ...hooks, "commit", "-q", "--allow-empty", "-m", "x"], {
      cwd: workspace,
    });
    const head = Bun.spawnSync(["git", "rev-parse", "HEAD"], { cwd: workspace }).stdout;
    return runStep(build, "Check the checkout", {
      VERSION: version,
      COMMIT: commit || head.toString().trim(),
    });
  };

  beforeEach(() => cp(inState("app.json"), path.join(workspace, "app.json")));

  test("accepts the checked commit and version", () => {
    expect(check(VERSION, "")).toMatchObject({ exitCode: 0 });
  });

  test("rejects a tag that differs from app.json", () => {
    expect(check("3.0.9", "")).toMatchObject({ exitCode: 1 });
  });

  test("rejects a tag that moved after the check", () => {
    expect(check(VERSION, COMMIT)).toMatchObject({ exitCode: 1 });
  });

  const PIN = "ab".repeat(32);

  test.each([
    ["accepts the pinned certificate", PIN, 0],
    ["rejects another certificate", "cd".repeat(32), 1],
  ])("%s with the workflow's checker, not the tag's", async (_case, digest, exitCode) => {
    const sdk = path.join(root, "sdk");
    const tools = [
      path.join(sdk, "cmdline-tools/latest/bin/sdkmanager"),
      path.join(sdk, "build-tools/36.0.0/apksigner"),
    ];
    const line = `Signer #1 certificate SHA-256 digest: ${digest}`;
    await Promise.all([
      ...tools.map((tool) => Bun.write(tool, `#!/bin/bash\necho "${line}"\n`)),
      cp(path.join(ROOT, "scripts/ci"), path.join(workspace, "checker/scripts/ci"), {
        recursive: true,
      }),
      Bun.write(
        path.join(workspace, "scripts/ci/check-release-cert.ts"),
        'console.log("tag checker"); process.exit(7);'
      ),
    ]);
    await Promise.all(tools.map((tool) => chmod(tool, 0o755)));

    const result = runStep(build, "Check the signing certificate", {
      ANDROID_HOME: sdk,
      BUILD_TOOLS: "36.0.0",
      APK: `release/${APKS[0]}`,
      RELEASE_CERT_SHA256: PIN,
    });

    expect(result.output).not.toContain("tag checker");
    expect(result.exitCode).toBe(exitCode);
  });
});

describe("release notes template", () => {
  const EXAMPLE = "nedaa-3.0.0-google.apk";

  test("shows, in both languages, the line its command prints for an intact file", async () => {
    const template = await Bun.file(path.join(ROOT, ".github/release-notes-template.md")).text();
    const command = template.match(/^sha256sum .*$/m)?.[0] ?? "";
    const verifyDownload = () =>
      Bun.spawnSync(["bash", "-c", command], { cwd: workspace }).stdout.toString().trim();
    await Bun.write(path.join(workspace, EXAMPLE), "apk");
    const sums = Bun.spawnSync(["sha256sum", EXAMPLE], { cwd: workspace });
    await Bun.write(path.join(workspace, CHECKSUMS_FILE), sums.stdout);

    expect(verifyDownload()).toBe(`${EXAMPLE}: OK`);
    expect(template.split(`${EXAMPLE}: OK`)).toHaveLength(3);

    await rm(path.join(workspace, EXAMPLE));
    expect(verifyDownload()).toBe("");
  });
});

describe("draft job", () => {
  const fill = (env: Readonly<Record<string, string>> = {}) =>
    runStep(draft, "Fill the draft", { PRERELEASE: "false", ...env });
  const inRelease = (name: string) => path.join(workspace, "release", name);

  beforeEach(async () => {
    const template = ".github/release-notes-template.md";
    await cp(path.join(ROOT, template), path.join(workspace, template));
    await Promise.all(APKS.map((name) => Bun.write(inRelease(name), `new ${name}`)));
    const sums = Bun.spawnSync(["sha256sum", ...APKS], { cwd: path.join(workspace, "release") });
    await Bun.write(inRelease(CHECKSUMS_FILE), sums.stdout);
  });

  test("the download check rejects a missing and a damaged APK", async () => {
    const check = () => runStep(draft, "Check the files").exitCode;
    expect(check()).toBe(0);
    await Bun.write(inRelease(APKS[0]), "damaged");
    expect(check()).not.toBe(0);
    await rm(inRelease(APKS[0]));
    expect(check()).not.toBe(0);
  });

  test("creates a complete draft with the template's notes", async () => {
    expect(fill()).toMatchObject({ exitCode: 0 });

    const [, created] = await releases();
    expect(created).toMatchObject({ tag_name: TAG, draft: true, prerelease: false });
    expect(created.body).toContain("-google.apk");
    expect(await assets()).toEqual(FILES);
    expect(await outputFile("summary")).toContain("https://example.test/draft");
    const create = (await calls()).split("\n").find((call) => call.startsWith("release create"));
    expect(create).toContain("--verify-tag");
    expect(create).not.toContain("--latest");
  });

  test("marks a test run as a prerelease that is never the latest", async () => {
    expect(fill({ PRERELEASE: "true" }).exitCode).toBe(0);
    expect((await releases())[1]).toMatchObject({ draft: true, prerelease: true });
    expect(await calls()).toContain("--prerelease --latest=false");
  });

  test("reuses a draft: keeps its notes, replaces its files, follows the input", async () => {
    await setReleases(RELEASE.DRAFT);
    await Promise.all(FILES.map((name) => Bun.write(inState(`assets/${name}`), "old")));

    expect(fill({ PRERELEASE: "true" }).exitCode).toBe(0);

    expect(await releases()).toEqual([{ ...RELEASE.DRAFT, prerelease: true }]);
    expect(await calls()).not.toContain("release create");
    expect(await Bun.file(inState(`assets/${APKS[0]}`)).text()).toBe(`new ${APKS[0]}`);
  });

  const untouched: [string, string, () => Promise<unknown>][] = [
    ["a published release", "already published", () => setReleases(RELEASE.PUBLISHED)],
    [
      "a published release beside a draft",
      "already published",
      () => setReleases(RELEASE.DRAFT, RELEASE.PUBLISHED),
    ],
    ["two drafts", "more than one draft", () => setReleases(RELEASE.DRAFT, RELEASE.DRAFT)],
    ["a moved tag", "moved", () => Bun.write(inState(`tags/${TAG}`), "2".repeat(40))],
    ["an unreadable release list", "HTTP 502", () => Bun.write(inState("api-down"), "")],
  ];

  test.each(untouched)("changes nothing for %s", async (_case, message, arrange) => {
    await arrange();
    const before = await releases();

    const { exitCode, output } = fill();

    expect(exitCode).not.toBe(0);
    expect(output).toContain(message);
    expect(await releases()).toEqual(before);
    expect(await assets()).toEqual([]);
    expect(await calls()).not.toMatch(/^release (create|edit|upload|delete)/m);
  });

  test.each([
    ["before the edit", "api --paginate", [RELEASE.DRAFT], /^release (edit|upload|delete)/m],
    ["before the upload", "release edit", [RELEASE.DRAFT], /^release (upload|delete)/m],
    ["after its creation", "release create", [], /^release (upload|delete)/m],
  ] as const)(
    "leaves a draft alone once someone publishes it %s",
    async (_case, command, existing, forbidden) => {
      await setReleases(...existing);
      await Bun.write(inState("publish-after"), command);

      const { exitCode, output } = fill({ PRERELEASE: "true" });

      expect(exitCode).not.toBe(0);
      expect(output).toContain("no longer a draft");
      expect(output).not.toContain("being removed");
      expect(await calls()).not.toMatch(forbidden);
    }
  );

  test("removes no file from a release published during a failing upload", async () => {
    await setReleases(RELEASE.DRAFT);
    await Bun.write(inState("publish-after"), "release upload");
    await Bun.write(inState("corrupt"), APKS[2]);
    expect(fill().exitCode).not.toBe(0);
    expect(await calls()).not.toContain("release delete");
    expect(await assets()).toEqual(FILES);
  });

  const faults: [string, string, string][] = [
    ["an upload that fails", "fail-upload", APKS[1]],
    ["a file damaged on the way", "corrupt", APKS[2]],
    ["a file swapped together with its checksum", "swap", APKS[0]],
  ];

  test.each(faults)("removes the draft it created after %s", async (_case, fault, name) => {
    await Bun.write(inState(fault), name);
    const { exitCode, output } = fill();
    expect(exitCode).not.toBe(0);
    expect(output).toContain("::error::");
    expect(await releases()).toEqual([RELEASE.OTHER]);
    expect(await outputFile("summary")).toBe("");
  });

  test.each(faults)("empties a reused draft after %s", async (_case, fault, name) => {
    await setReleases(RELEASE.DRAFT);
    await Bun.write(inState(fault), name);
    expect(fill().exitCode).not.toBe(0);
    expect(await releases()).toEqual([RELEASE.DRAFT]);
    expect(await assets()).toEqual([]);
  });

  test("rejects a reused draft that holds another file, and keeps that file", async () => {
    await setReleases(RELEASE.DRAFT);
    await Bun.write(inState("assets/extra.txt"), "x");
    const { exitCode, output } = fill();
    expect(exitCode).not.toBe(0);
    expect(output).toContain("extra.txt");
    expect(await assets()).toEqual(["extra.txt"]);
  });
});
