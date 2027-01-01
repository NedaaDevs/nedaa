import { screen, userEvent, within } from "@testing-library/react-native";

import { COMPARE_PART } from "@/components/quran/engine/settings/MushafCompareSheet";
import MushafRow from "@/components/quran/engine/settings/MushafRow";
import ReaderBottomSheet, {
  READER_PANEL_PART,
  ReaderBesideContext,
} from "@/components/quran/sheets/ReaderBottomSheet";
import { DownloadStatus, QuranTheme } from "@/enums/quran";
import { EngineMushaf } from "@/enums/quranReader";
import type { EngineMushafChoice } from "@/hooks/useEngineMushafs";
import i18n from "@/localization/i18n";
import { mushafChoice } from "@/test-helpers/engineMushafChoices";
import { renderWithTheme } from "@/test-helpers/theme";

jest.mock("react-native-safe-area-context", () =>
  jest.requireActual("@/test-helpers/safeAreaMock")
);
jest.mock("react-native-reanimated", () => jest.requireActual("@/test-helpers/reanimatedMock"));
jest.mock("@gorhom/bottom-sheet", () => jest.requireActual("@/test-helpers/bottomSheetMock"));
const mockChoices: { mushafs: EngineMushafChoice[] } = { mushafs: [] };
const mockChoose = jest.fn();
const mockPause = jest.fn();
jest.mock("@/hooks/useEngineMushafs", () => ({
  useEngineMushafs: () => ({ ...mockChoices, choose: mockChoose, pause: mockPause }),
}));
const mockNetwork = { mobile: false, offline: false };
jest.mock("@/hooks/useSpendsMobileData", () => ({
  useSpendsMobileData: () => mockNetwork.mobile,
}));
jest.mock("@/hooks/useIsOffline", () => ({ useIsOffline: () => mockNetwork.offline }));

const { MADINAH_1441, MADINAH_1405 } = EngineMushaf;
const t = i18n.t.bind(i18n);
const size = t("quran.download.sizeMB", { size: "83" });
const NEW = t("quran.mushaf.print1441");
const CLASSIC = t("quran.mushaf.print1405");
const NAME_1441 = t("quran.mushaf.name1441");
const NAME_1405 = t("quran.version.v1");

const offer = (first: EngineMushafChoice, second: EngineMushafChoice) => {
  mockChoices.mushafs = [first, second];
};
const radio = (name: string) => screen.getByRole("radio", { name: new RegExp(`^${name}`) });
const button = (name: string) => screen.getByRole("button", { name });
const openCompare = () => userEvent.press(button(t("quran.mushaf.compare")));

beforeEach(() => {
  jest.clearAllMocks();
  mockNetwork.mobile = false;
  mockNetwork.offline = false;
  offer(
    mushafChoice(MADINAH_1441, { chosen: true }),
    mushafChoice(MADINAH_1405, { status: DownloadStatus.IDLE })
  );
});

describe("MushafRow", () => {
  it("offers both mushafs, saying which is saved and what the other one downloads", async () => {
    await renderWithTheme(<MushafRow />);
    expect(radio(NAME_1441)).toBeSelected();
    expect(radio(NAME_1405)).not.toBeSelected();
    expect(screen.getByText(t("quran.mushaf.saved", { print: NEW }))).toBeOnTheScreen();
    expect(
      screen.getByText(t("quran.mushaf.toDownload", { print: CLASSIC, size }))
    ).toBeOnTheScreen();
  });

  it("takes the mushaf that is tapped", async () => {
    await renderWithTheme(<MushafRow />);
    await userEvent.press(radio(NAME_1405));
    expect(mockChoose).toHaveBeenCalledWith(MADINAH_1405);
  });

  it("names the cost of a download on mobile data", async () => {
    mockNetwork.mobile = true;
    await renderWithTheme(<MushafRow />);
    expect(screen.getByText(t("quran.download.cellularWarning", { size }))).toBeOnTheScreen();
  });

  it("shows how far the chosen one has come, and which one is read until then", async () => {
    offer(
      mushafChoice(MADINAH_1441),
      mushafChoice(MADINAH_1405, {
        status: DownloadStatus.DOWNLOADING,
        progress: 35 / 83,
        chosen: true,
      })
    );
    await renderWithTheme(<MushafRow />);
    const come = t("quran.download.sizeProgress", { downloaded: "35", total: "83" });
    expect(within(radio(NAME_1405)).getByText(come)).toBeOnTheScreen();
    expect(screen.getByRole("progressbar", { name: NAME_1405 })).toBeOnTheScreen();
    expect(
      within(radio(NAME_1441)).getByText(t("quran.mushaf.readingUntil", { name: NAME_1405 }))
    ).toBeOnTheScreen();
    // A control inside the radio would be out of a screen reader's reach.
    expect(within(radio(NAME_1405)).queryByRole("button")).toBeNull();
    await userEvent.press(button(t("quran.download.pause")));
    expect(mockPause).toHaveBeenCalledTimes(1);
  });

  it.each([
    [DownloadStatus.PAUSED, "quran.download.paused", "quran.download.resume"],
    [DownloadStatus.ERROR, "quran.engine.failed", "quran.download.retry"],
  ] as const)("says it is %s and goes on with a tap", async (status, line, action) => {
    offer(
      mushafChoice(MADINAH_1441),
      mushafChoice(MADINAH_1405, { status, held: true, chosen: true })
    );
    await renderWithTheme(<MushafRow />);
    expect(screen.getByText(t(line))).toBeOnTheScreen();
    await userEvent.press(button(t(action)));
    expect(mockChoose).toHaveBeenCalledWith(MADINAH_1405);
  });

  it("offers the download of a chosen mushaf that has not begun", async () => {
    offer(
      mushafChoice(MADINAH_1441),
      mushafChoice(MADINAH_1405, { status: DownloadStatus.IDLE, chosen: true })
    );
    await renderWithTheme(<MushafRow />);
    await userEvent.press(button(t("quran.engine.download", { size })));
    expect(mockChoose).toHaveBeenCalledWith(MADINAH_1405);
  });

  // A control that is replaced takes a screen reader's focus with it.
  it("keeps one control in place as the download runs, stops and fails", async () => {
    const stand = (status: DownloadStatus) =>
      offer(
        mushafChoice(MADINAH_1441),
        mushafChoice(MADINAH_1405, { status, held: true, chosen: true })
      );
    stand(DownloadStatus.DOWNLOADING);
    await renderWithTheme(<MushafRow />);
    const control = button(t("quran.download.pause"));
    for (const [status, label] of [
      [DownloadStatus.PAUSED, "quran.download.resume"],
      [DownloadStatus.DOWNLOADING, "quran.download.pause"],
      [DownloadStatus.ERROR, "quran.download.retry"],
    ] as const) {
      stand(status);
      await screen.rerender(<MushafRow />);
      expect(button(t(label))).toBe(control);
    }
  });

  it.each([
    [DownloadStatus.DOWNLOADING, "quran.engine.offline"],
    [DownloadStatus.ERROR, "quran.engine.needsConnection"],
  ] as const)("says what a %s download waits for offline", async (status, line) => {
    mockNetwork.offline = true;
    offer(mushafChoice(MADINAH_1441), mushafChoice(MADINAH_1405, { status, chosen: true }));
    await renderWithTheme(<MushafRow />);
    expect(screen.getByText(t(line))).toBeOnTheScreen();
  });

  it("opens both pages side by side, where a tap takes one", async () => {
    await renderWithTheme(<MushafRow />);
    expect(screen.queryByText(t("quran.mushaf.compareLine"))).toBeNull();
    await openCompare();
    expect(screen.getByText(t("quran.mushaf.compareLine"))).toBeOnTheScreen();
    const pages = within(screen.getByTestId(COMPARE_PART.PAGES));
    expect(pages.getAllByRole("radio")).toHaveLength(2);
    await userEvent.press(pages.getByRole("radio", { name: new RegExp(`^${NAME_1405}`) }));
    expect(mockChoose).toHaveBeenCalledWith(MADINAH_1405);
    expect(screen.getByText(t("quran.mushaf.compareLine"))).toBeOnTheScreen();
  });

  it("opens the pages in a window of their own over the settings panel", async () => {
    await renderWithTheme(
      <ReaderBesideContext value={{}}>
        <ReaderBottomSheet onClose={jest.fn()} quranTheme={QuranTheme.NEDAA_LIGHT}>
          <MushafRow />
        </ReaderBottomSheet>
      </ReaderBesideContext>
    );
    await openCompare();
    expect(
      within(screen.getByTestId(READER_PANEL_PART.WINDOW)).getByText(t("quran.mushaf.compareLine"))
    ).toBeOnTheScreen();
  });
});
