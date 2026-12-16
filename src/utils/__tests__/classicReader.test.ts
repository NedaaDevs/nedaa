import { DownloadStatus, MushafVersion } from "@/enums/quran";
import { getStartMajor } from "@/services/firstVersion";
import { hasCurrentEdition, startedEarlier } from "@/utils/classicReader";

jest.mock("@/services/firstVersion", () => ({ getStartMajor: jest.fn() }));

const COMPLETE = { status: DownloadStatus.COMPLETE, progress: null };
const PAUSED = { status: DownloadStatus.PAUSED, progress: null };

describe("startedEarlier", () => {
  it.each([
    [null, true],
    [1, true],
    [2, true],
    [3, false],
    [4, false],
  ])("for a start on major %s is %s", (major, earlier) => {
    jest.mocked(getStartMajor).mockReturnValue(major);

    expect(startedEarlier()).toBe(earlier);
  });
});

describe("hasCurrentEdition", () => {
  const currentVersion = MushafVersion.V2;

  it.each([
    ["the current edition is whole", { [MushafVersion.V2]: COMPLETE }, true],
    ["the current edition is part-way down", { [MushafVersion.V2]: PAUSED }, false],
    ["no edition is on the phone", {}, false],
    ["only another edition is whole", { [MushafVersion.V1]: COMPLETE }, false],
    [
      "another is whole and the current one part-way down",
      { [MushafVersion.V1]: COMPLETE, [MushafVersion.V2]: PAUSED },
      false,
    ],
  ])("when %s", (_, versionDownloads, whole) => {
    expect(hasCurrentEdition({ currentVersion, versionDownloads })).toBe(whole);
  });
});
