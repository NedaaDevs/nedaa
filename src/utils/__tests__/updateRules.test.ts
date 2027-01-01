import { ONE_DAY_MS } from "@/utils/phase";
import {
  isCheckDue,
  isNewerVersion,
  isReleasePage,
  readRelease,
  shouldShowUpdate,
} from "@/utils/updateRules";

const PAGE = "https://github.com/nedaa-app/nedaa/releases/tag/v3.1.0";

describe("isNewerVersion", () => {
  it.each([
    ["v3.10.0", "3.9.0", true],
    ["v3.9.0", "3.10.0", false],
    ["v4.0.0", "3.99.99", true],
    ["v3.0.2", "3.0.1", true],
    ["v3.0.1", "3.0.1", false],
    ["v2.9.9", "3.0.0", false],
  ])("compares %s with %s by number", (candidate, installed, newer) => {
    expect(isNewerVersion(candidate, installed)).toBe(newer);
  });

  it.each(["", "latest", "v3.1", "v3.1.0-beta.1", "v3.1.0.1", "v3..1", "release-v3.1.0"])(
    "ignores the tag %p",
    (tag) => expect(isNewerVersion(tag, "3.0.0")).toBe(false)
  );

  it("is false when the installed version can't be read", () => {
    expect(isNewerVersion("v3.1.0", "?")).toBe(false);
  });
});

describe("isCheckDue", () => {
  const now = 10 * ONE_DAY_MS;

  it("is due before the first check", () => expect(isCheckDue(null, now)).toBe(true));
  it("waits out the day", () => expect(isCheckDue(now - ONE_DAY_MS + 1, now)).toBe(false));
  it("is due a day later", () => expect(isCheckDue(now - ONE_DAY_MS, now)).toBe(true));
  it("is due when the last check is in the future", () =>
    expect(isCheckDue(now + 1, now)).toBe(true));
});

describe("isReleasePage", () => {
  it("accepts a page of the app's repository", () => expect(isReleasePage(PAGE)).toBe(true));

  it.each([
    "http://github.com/nedaa-app/nedaa/releases/tag/v3.1.0",
    "https://github.com/nedaa-app/nedaa-other/releases",
    "https://github.com/NedaaDevs/nedaa/releases/tag/v3.1.0",
    "https://github.com/someone-else/nedaa/releases/tag/v3.1.0",
    "https://github.com.example.org/nedaa-app/nedaa/releases",
    "https://example.org/https://github.com/nedaa-app/nedaa/releases",
    "https://github.com/nedaa-app/nedaa/../../other/repo",
    "https://github.com/nedaa-app/nedaa/%2e%2e/other",
    "https://github.com/nedaa-app/nedaa/releases?next=https://example.org",
    "https://github.com/nedaa-app/nedaa/releases\n",
    "https://github.com/nedaa-app/nedaa/",
    "",
  ])("refuses %p", (url) => expect(isReleasePage(url)).toBe(false));
});

describe("readRelease", () => {
  const body = { version: "v3.1.0", url: PAGE };

  it("reads the version without its v, and the page", () => {
    expect(readRelease({ ...body, notes: "" })).toEqual({ version: "3.1.0", url: PAGE });
  });

  it("reads back what it returned", () => {
    const release = { version: "3.1.0", url: PAGE };
    expect(readRelease(release)).toEqual(release);
  });

  it.each([
    ["a version with a suffix", { ...body, version: "3.1.0-beta.1" }],
    ["another version form", { ...body, version: "nightly" }],
    ["a version that is no text", { ...body, version: 310 }],
    ["another site's page", { ...body, url: "https://example.org/v3.1.0" }],
    ["a missing page", { ...body, url: undefined }],
    ["the code host's own shape", { tag_name: "v3.1.0", html_url: PAGE }],
    ["a list", [body]],
    ["null", null],
    ["text", "v3.1.0"],
  ])("has no result for %s", (_name, value) => expect(readRelease(value)).toBeNull());
});

describe("shouldShowUpdate", () => {
  const latest = { version: "3.10.0", url: PAGE };
  const base = { installed: "3.9.0", latest, dismissedVersion: null, autoCheck: true };

  it("shows a newer version", () => expect(shouldShowUpdate(base)).toBe(true));
  it("has nothing to show before a check", () =>
    expect(shouldShowUpdate({ ...base, latest: null })).toBe(false));
  it("goes once the version is installed", () =>
    expect(shouldShowUpdate({ ...base, installed: "3.10.0" })).toBe(false));
  it("stays quiet about a dismissed version", () =>
    expect(shouldShowUpdate({ ...base, dismissedVersion: "3.10.0" })).toBe(false));
  it("returns for a version newer than the dismissed one", () =>
    expect(shouldShowUpdate({ ...base, dismissedVersion: "3.9.5" })).toBe(true));
  it("stays quiet about a version older than the dismissed one", () =>
    expect(shouldShowUpdate({ ...base, dismissedVersion: "3.11.0" })).toBe(false));
  it("stays quiet while the automatic check is off", () =>
    expect(shouldShowUpdate({ ...base, autoCheck: false })).toBe(false));
});
