import { DownloadStatus } from "@/enums/quran";
import {
  pausesOffline,
  EngineInstallStep,
  EngineUpdate,
  holdsListedFiles,
  ornamentsStartByThemselves,
  planEngineInstall,
  resumesWhenOnline,
  startsByItself,
  yieldsToMobileData,
  type EngineMarker,
} from "@/services/quran-engine/engineDataPlan";

const NO_UPDATE: EngineUpdate = EngineUpdate.NONE;

const release = (version: string, sha256 = "z".repeat(64)) => ({ version, sha256 });
const RELEASE = release("v0.7.0");
const FILES = [{ name: "001.qvp", bytes: 1, sha256: "a".repeat(64) }];
const marker = (dataVersion: string): EngineMarker => ({
  dataVersion,
  installedAt: 1,
  sha256: RELEASE.sha256,
  files: FILES,
});

const FULL = [
  EngineInstallStep.DOWNLOAD,
  EngineInstallStep.UNZIP,
  EngineInstallStep.VERIFY,
  EngineInstallStep.MARK,
];
const FROM_ZIP = [EngineInstallStep.UNZIP, EngineInstallStep.VERIFY, EngineInstallStep.MARK];

describe("planEngineInstall", () => {
  it("downloads everything on a phone without the data", () => {
    expect(
      planEngineInstall({
        marker: null,
        wanted: RELEASE,
        zipOnDisk: false,
        filesVerified: false,
      })
    ).toEqual(FULL);
  });

  it("starts from the downloaded zip when the app died while unzipping", () => {
    expect(
      planEngineInstall({
        marker: null,
        wanted: RELEASE,
        zipOnDisk: true,
        filesVerified: false,
      })
    ).toEqual(FROM_ZIP);
  });

  it("does nothing when the wanted data is installed and whole", () => {
    expect(
      planEngineInstall({
        marker: marker("v0.7.0"),
        wanted: RELEASE,
        zipOnDisk: false,
        filesVerified: true,
      })
    ).toEqual([EngineInstallStep.NONE]);
  });

  it("downloads the new data when an older version is installed", () => {
    expect(
      planEngineInstall({
        marker: marker("v0.6.0"),
        wanted: RELEASE,
        zipOnDisk: false,
        filesVerified: true,
      })
    ).toEqual(FULL);
  });

  // The same version published again with other files is another release.
  it.each([
    ["another zip", release("v0.7.0", "y".repeat(64)), marker("v0.7.0")],
    ["a record kept without a hash", RELEASE, { ...marker("v0.7.0"), sha256: undefined }],
  ])("downloads the installed version again for %s", (_, wanted, installed) => {
    expect(
      planEngineInstall({
        marker: installed,
        wanted,
        zipOnDisk: false,
        filesVerified: true,
      })
    ).toEqual(FULL);
  });

  it("downloads again when an installed file is missing or damaged", () => {
    expect(
      planEngineInstall({
        marker: marker("v0.7.0"),
        wanted: RELEASE,
        zipOnDisk: false,
        filesVerified: false,
      })
    ).toEqual(FULL);
  });
});

describe("holdsListedFiles", () => {
  const [page] = FILES;
  const other = { name: "002.qvp", bytes: 2, sha256: "b".repeat(64) };

  it("holds when every listed file is recorded, in any order, beside others", () => {
    expect(holdsListedFiles([other, page], [page, other])).toBe(true);
    expect(holdsListedFiles([page, other], [page])).toBe(true);
  });

  it.each([
    ["a file the record lacks", [page, other]],
    ["a file of another size", [{ ...page, bytes: 9 }]],
    ["a file of another hash", [{ ...page, sha256: "c".repeat(64) }]],
  ])("fails on %s", (_, listed) => {
    expect(holdsListedFiles([page], listed)).toBe(false);
  });
});

describe("ornamentsStartByThemselves", () => {
  const base = {
    status: DownloadStatus.COMPLETE,
    offline: false,
    foreground: true,
    held: false,
  };

  // Whether the network spends mobile data is no part of the rule.
  it("starts beside whole pages, on any connection", () => {
    expect(ornamentsStartByThemselves(base)).toBe(true);
  });

  it.each([
    ["pages still missing", { status: DownloadStatus.IDLE }],
    ["pages on their way", { status: DownloadStatus.DOWNLOADING }],
    ["no network", { offline: true }],
    ["the app in the background", { foreground: false }],
    ["data the reader holds", { held: true }],
  ])("waits with %s", (_, change) => {
    expect(ornamentsStartByThemselves({ ...base, ...change })).toBe(false);
  });
});

describe("startsByItself", () => {
  const base = {
    status: DownloadStatus.IDLE,
    spendsMobileData: false as boolean | undefined,
    offline: false,
    foreground: true,
    held: false,
    byReader: false,
    update: NO_UPDATE,
  };

  it("starts on Wi-Fi", () => {
    expect(startsByItself(base)).toBe(true);
    expect(startsByItself({ ...base, status: DownloadStatus.PAUSED })).toBe(true);
  });

  it("waits for a tap on mobile data, or until the network is known", () => {
    expect(startsByItself({ ...base, spendsMobileData: true })).toBe(false);
    expect(startsByItself({ ...base, spendsMobileData: undefined })).toBe(false);
  });

  it("resumes on mobile data a download the reader's tap started", () => {
    const tapped = { ...base, status: DownloadStatus.PAUSED, byReader: true };
    expect(startsByItself({ ...tapped, spendsMobileData: true })).toBe(true);
    expect(startsByItself({ ...tapped, spendsMobileData: undefined })).toBe(false);
  });

  it("does not start offline, in the background, after the reader paused, or once running or done", () => {
    expect(startsByItself({ ...base, offline: true })).toBe(false);
    expect(startsByItself({ ...base, foreground: false })).toBe(false);
    expect(startsByItself({ ...base, held: true })).toBe(false);
    expect(startsByItself({ ...base, status: DownloadStatus.DOWNLOADING })).toBe(false);
    expect(startsByItself({ ...base, status: DownloadStatus.COMPLETE })).toBe(false);
    expect(startsByItself({ ...base, status: DownloadStatus.ERROR })).toBe(false);
  });

  it("starts an update on Wi-Fi in the foreground, as a first download", () => {
    const waiting = { ...base, status: DownloadStatus.COMPLETE, update: EngineUpdate.WAITING };
    expect(startsByItself(waiting)).toBe(true);
    expect(startsByItself({ ...waiting, spendsMobileData: true })).toBe(false);
    expect(startsByItself({ ...waiting, spendsMobileData: undefined })).toBe(false);
    expect(startsByItself({ ...waiting, offline: true })).toBe(false);
    expect(startsByItself({ ...waiting, foreground: false })).toBe(false);
    expect(startsByItself({ ...waiting, held: true })).toBe(false);
    expect(startsByItself({ ...waiting, update: EngineUpdate.RUNNING })).toBe(false);
  });
});

describe("resumesWhenOnline", () => {
  it("promises nothing the reader holds or that waits for Retry", () => {
    const at = (status: DownloadStatus, held = false) => resumesWhenOnline({ status, held });
    expect(at(DownloadStatus.DOWNLOADING)).toBe(true);
    expect(at(DownloadStatus.PAUSED)).toBe(true);
    expect(at(DownloadStatus.PAUSED, true)).toBe(false);
    expect(at(DownloadStatus.IDLE, true)).toBe(false);
    expect(at(DownloadStatus.ERROR)).toBe(false);
    expect(at(DownloadStatus.COMPLETE)).toBe(false);
  });
});

describe("pausesOffline", () => {
  it("pauses a running update when the phone goes offline", () => {
    expect(pausesOffline({ offline: true, update: EngineUpdate.RUNNING })).toBe(true);
  });

  it("leaves an update alone online, and nothing running offline", () => {
    expect(pausesOffline({ offline: false, update: EngineUpdate.RUNNING })).toBe(false);
    expect(pausesOffline({ offline: true, update: EngineUpdate.WAITING })).toBe(false);
    expect(pausesOffline({ offline: true, update: EngineUpdate.NONE })).toBe(false);
  });
});

describe("yieldsToMobileData", () => {
  const running = {
    status: DownloadStatus.DOWNLOADING,
    spendsMobileData: true as boolean | undefined,
    byReader: false,
    update: NO_UPDATE,
  };

  it("stops a download the app started once the phone is on mobile data", () => {
    expect(yieldsToMobileData(running)).toBe(true);
  });

  it("keeps a download the reader started, or one on Wi-Fi", () => {
    expect(yieldsToMobileData({ ...running, byReader: true })).toBe(false);
    expect(yieldsToMobileData({ ...running, spendsMobileData: false })).toBe(false);
    expect(yieldsToMobileData({ ...running, spendsMobileData: undefined })).toBe(false);
    expect(yieldsToMobileData({ ...running, status: DownloadStatus.PAUSED })).toBe(false);
  });

  it("stops an update once the phone is on mobile data", () => {
    const updating = { ...running, status: DownloadStatus.COMPLETE, update: EngineUpdate.RUNNING };
    expect(yieldsToMobileData(updating)).toBe(true);
    expect(yieldsToMobileData({ ...updating, spendsMobileData: false })).toBe(false);
    expect(yieldsToMobileData({ ...updating, update: EngineUpdate.WAITING })).toBe(false);
  });
});
