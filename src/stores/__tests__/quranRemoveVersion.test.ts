import { DownloadStatus, MushafVersion, OrnamentCategory } from "@/enums/quran";
import Storage from "expo-sqlite/kv-store";

import { useQuranStore } from "@/stores/quran";

jest.mock("expo-sqlite/kv-store", () => ({
  getItem: jest.fn(),
  setItem: jest.fn(),
  removeItem: jest.fn(),
}));

const COMPLETE = { status: DownloadStatus.COMPLETE, progress: null };

// A V1 reader on page 121, with the editions given on the phone.
const readingV1With = (versions: MushafVersion[]) =>
  useQuranStore.setState({
    currentVersion: MushafVersion.V1,
    selectedVersion: MushafVersion.V1,
    currentPage: 121,
    enginePlace: { page: 120, stored: 121, version: MushafVersion.V1 },
    onboardingComplete: true,
    versionDownloads: Object.fromEntries(versions.map((v) => [v, COMPLETE])),
  });

const saved = () => {
  const { currentVersion, currentPage, enginePlace, onboardingComplete } = useQuranStore.getState();
  return { currentVersion, currentPage, enginePlace, onboardingComplete };
};

describe("removing an edition", () => {
  it("moves today's reader to an edition still on the phone", () => {
    readingV1With([MushafVersion.V1, MushafVersion.V2]);
    useQuranStore.getState().removeVersion(MushafVersion.V1);
    expect(useQuranStore.getState().currentVersion).toBe(MushafVersion.V2);
  });

  it("sends today's reader back to the editions when none is left", () => {
    readingV1With([MushafVersion.V2]);
    useQuranStore.setState({ currentVersion: MushafVersion.V2 });
    useQuranStore.getState().removeVersion(MushafVersion.V2);
    expect(useQuranStore.getState().onboardingComplete).toBe(false);
  });

  // The engine reads the saved page by its edition's numbering, not its images.
  it.each([
    ["another edition is left", [MushafVersion.V1, MushafVersion.V2]],
    ["it was the last edition", [MushafVersion.V1]],
  ])("keeps the saved place and its edition when %s", (_, versions) => {
    readingV1With(versions);
    useQuranStore.getState().removeVersion(MushafVersion.V1, { keepsPlace: true });

    expect(saved()).toEqual({
      currentVersion: MushafVersion.V1,
      currentPage: 121,
      enginePlace: { page: 120, stored: 121, version: MushafVersion.V1 },
      onboardingComplete: true,
    });
    const state = useQuranStore.getState();
    expect(state.versionDownloads[MushafVersion.V1]).toBeUndefined();
    expect(state.selectedVersion).toBeNull();
  });

  it("drops the edition's page holder style whether or not the place stays", () => {
    const holder = OrnamentCategory.PAGE_HOLDER;
    for (const options of [undefined, { keepsPlace: true }]) {
      readingV1With([MushafVersion.V1, MushafVersion.V2]);
      useQuranStore.setState({
        ornamentResolved: { [holder]: { [MushafVersion.V1]: "a", [MushafVersion.V2]: "b" } },
      });
      useQuranStore.getState().removeVersion(MushafVersion.V1, options);
      expect(useQuranStore.getState().ornamentResolved[holder]).toEqual({
        [MushafVersion.V2]: "b",
      });
    }
  });
});

// Images deleted under the new reader leave Classic an edition it cannot draw.
describe("settling Classic's edition", () => {
  const place = { page: 120, stored: 121, version: MushafVersion.V1 };
  const gone = () => useQuranStore.getState().classicEditionGone;
  beforeEach(() => useQuranStore.setState({ classicEditionGone: false }));

  it("marks Classic's edition gone only when the new reader deletes it", () => {
    readingV1With([MushafVersion.V1, MushafVersion.V2]);
    useQuranStore.getState().removeVersion(MushafVersion.V2, { keepsPlace: true });
    expect(gone()).toBe(false);
    useQuranStore.getState().removeVersion(MushafVersion.V1, { keepsPlace: true });
    expect(gone()).toBe(true);
  });

  it("moves to an edition still on the phone, keeping the place", () => {
    readingV1With([MushafVersion.V1, MushafVersion.V2]);
    useQuranStore.getState().removeVersion(MushafVersion.V1, { keepsPlace: true });
    useQuranStore.getState().settleClassicEdition();

    expect(saved()).toEqual({
      currentVersion: MushafVersion.V2,
      currentPage: 121,
      enginePlace: { ...place, version: MushafVersion.V2 },
      onboardingComplete: true,
    });
    expect(gone()).toBe(false);
  });

  // Written for another page or edition, it did not hold before either.
  it.each([
    ["another page", { ...place, stored: 130 }],
    ["another edition", { ...place, version: MushafVersion.V4 }],
    ["no turn", null],
  ])("leaves a place from %s as it is", (_, stale) => {
    readingV1With([MushafVersion.V1, MushafVersion.V2]);
    useQuranStore.setState({ enginePlace: stale });
    useQuranStore.getState().removeVersion(MushafVersion.V1, { keepsPlace: true });
    useQuranStore.getState().settleClassicEdition();
    expect(saved()).toMatchObject({ currentVersion: MushafVersion.V2, enginePlace: stale });
  });

  it("opens Classic's picker when no edition is left, keeping the place", () => {
    readingV1With([MushafVersion.V1]);
    useQuranStore.getState().removeVersion(MushafVersion.V1, { keepsPlace: true });
    useQuranStore.getState().settleClassicEdition();

    expect(saved()).toEqual({
      currentVersion: MushafVersion.V1,
      currentPage: 121,
      enginePlace: place,
      onboardingComplete: false,
    });
    expect(gone()).toBe(false);
  });

  // Text pages chosen at the start, then Mushaf: nothing was deleted.
  it("leaves Classic alone where nothing was deleted", () => {
    readingV1With([]);
    useQuranStore.setState({ selectedVersion: null });
    const before = useQuranStore.getState();
    useQuranStore.getState().settleClassicEdition();
    expect(useQuranStore.getState()).toBe(before);
  });

  it("forgets the mark once Classic's edition is on the phone again", () => {
    readingV1With([MushafVersion.V1, MushafVersion.V2]);
    useQuranStore.getState().removeVersion(MushafVersion.V1, { keepsPlace: true });
    const { updateDownloadState } = useQuranStore.getState();
    updateDownloadState(MushafVersion.V2, { status: DownloadStatus.COMPLETE });
    expect(gone()).toBe(true);
    updateDownloadState(MushafVersion.V1, { status: DownloadStatus.COMPLETE });
    expect(gone()).toBe(false);
  });

  it("keeps the mark when Classic deletes another edition", () => {
    readingV1With([MushafVersion.V1, MushafVersion.V2, MushafVersion.V4]);
    useQuranStore.getState().removeVersion(MushafVersion.V1, { keepsPlace: true });
    useQuranStore.getState().removeVersion(MushafVersion.V2);
    expect(gone()).toBe(true);
    useQuranStore.getState().settleClassicEdition();
    expect(useQuranStore.getState().currentVersion).toBe(MushafVersion.V4);
  });

  it("forgets the mark when Classic's own delete moves it to an edition on the phone", () => {
    readingV1With([MushafVersion.V1, MushafVersion.V2]);
    useQuranStore.setState({ classicEditionGone: true });
    useQuranStore.getState().removeVersion(MushafVersion.V1);
    expect(useQuranStore.getState().currentVersion).toBe(MushafVersion.V2);
    expect(gone()).toBe(false);
  });

  describe("across a restart", () => {
    const stored = () => {
      const calls = jest.mocked(Storage.setItem).mock.calls;
      return JSON.parse(String(calls[calls.length - 1][1]));
    };
    // The mark in memory starts opposite to the one expected back.
    const restart = async (value: object, before: boolean) => {
      jest.mocked(Storage.getItem).mockResolvedValue(JSON.stringify(value));
      useQuranStore.setState({ classicEditionGone: before });
      await useQuranStore.persist.rehydrate();
    };

    it("keeps the mark", async () => {
      readingV1With([MushafVersion.V1]);
      useQuranStore.getState().removeVersion(MushafVersion.V1, { keepsPlace: true });
      await restart(stored(), false);
      expect(gone()).toBe(true);
    });

    it("reads a record from before the mark as nothing deleted", async () => {
      readingV1With([MushafVersion.V1]);
      const { state } = stored();
      const { classicEditionGone: _mark, ...older } = state;
      await restart({ state: older, version: 0 }, true);
      expect(gone()).toBe(false);
    });
  });
});
