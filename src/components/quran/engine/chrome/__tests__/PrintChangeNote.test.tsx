import { screen, userEvent } from "@testing-library/react-native";
import { StyleSheet } from "react-native";
import { getTokenValue } from "tamagui";

import PrintChangeNote from "@/components/quran/engine/chrome/PrintChangeNote";
import { NOTICE_CARD_PART } from "@/components/ui/notice-card";
import { NEDAA_LIGHT } from "@/constants/Palette";
import { DownloadStatus } from "@/enums/quran";
import { EngineMushaf } from "@/enums/quranReader";
import type { EngineMushafChoice } from "@/hooks/useEngineMushafs";
import i18n from "@/localization/i18n";
import { mushafChoice } from "@/test-helpers/engineMushafChoices";
import { renderWithTheme } from "@/test-helpers/theme";

const { MADINAH_1441, MADINAH_1405 } = EngineMushaf;
const mockChoices: { mushafs: EngineMushafChoice[] } = { mushafs: [] };
const mockChoose = jest.fn();
jest.mock("@/hooks/useEngineMushafs", () => ({
  useEngineMushafs: () => ({ ...mockChoices, choose: mockChoose }),
}));
const mockNetwork = { mobile: false };
jest.mock("@/hooks/useSpendsMobileData", () => ({
  useSpendsMobileData: () => mockNetwork.mobile,
}));
const size = i18n.t("quran.download.sizeMB", { size: "83" });
const GET = i18n.t("quran.mushaf.get1405", { size });

beforeEach(() => {
  mockChoose.mockClear();
  mockNetwork.mobile = false;
  mockChoices.mushafs = [mushafChoice(MADINAH_1441, { chosen: true })];
});

describe("PrintChangeNote", () => {
  it("says the pages changed and that the reader's marks stay on their ayahs", async () => {
    await renderWithTheme(<PrintChangeNote onClose={jest.fn()} />);
    expect(screen.getByText(i18n.t("quran.note1405.title"))).toBeOnTheScreen();
    expect(screen.getByText(i18n.t("quran.note1405.body"))).toBeOnTheScreen();
  });

  it("is the app's notice card, read as one", async () => {
    await renderWithTheme(<PrintChangeNote onClose={jest.fn()} />);
    expect(
      screen.getByTestId(NOTICE_CARD_PART.GLYPH, { includeHiddenElements: true })
    ).toBeOnTheScreen();
    expect(screen.getByTestId(NOTICE_CARD_PART.TEXT)).toHaveAccessibleName(
      new RegExp(i18n.t("quran.note1405.body").slice(0, 20))
    );
  });

  it("sits on the raised surface, so the page's words never show through", async () => {
    await renderWithTheme(<PrintChangeNote onClose={jest.fn()} />);
    const frame = screen.getByTestId(NOTICE_CARD_PART.FRAME);
    expect(StyleSheet.flatten(frame.props.style)).toMatchObject({
      backgroundColor: NEDAA_LIGHT.raised.hex,
    });
  });

  it("gives OK a full touch target, however short its word", async () => {
    await renderWithTheme(<PrintChangeNote onClose={jest.fn()} />);
    const ok = screen.getByRole("button", { name: i18n.t("common.ok") });
    const target = getTokenValue("$target", "size");
    expect(StyleSheet.flatten(ok.props.style)).toMatchObject({
      minWidth: target,
      minHeight: target,
    });
  });

  it("goes away on OK", async () => {
    const onClose = jest.fn();
    await renderWithTheme(<PrintChangeNote onClose={onClose} />);
    await userEvent.press(screen.getByRole("button", { name: i18n.t("common.ok") }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("gets the 1405 pages on a tap, naming their size, and goes away", async () => {
    mockChoices.mushafs.push(mushafChoice(MADINAH_1405, { status: DownloadStatus.IDLE }));
    const onClose = jest.fn();
    await renderWithTheme(<PrintChangeNote onClose={onClose} />);
    expect(mockChoose).not.toHaveBeenCalled();
    await userEvent.press(screen.getByRole("button", { name: GET }));
    expect(mockChoose).toHaveBeenCalledWith(MADINAH_1405);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it.each([true, false])("names the cost on mobile data: %s", async (mobile) => {
    mockNetwork.mobile = mobile;
    mockChoices.mushafs.push(mushafChoice(MADINAH_1405, { status: DownloadStatus.IDLE }));
    await renderWithTheme(<PrintChangeNote onClose={jest.fn()} />);
    const cost = i18n.t("quran.download.cellularWarning", { size });
    expect(screen.queryAllByText(cost)).toHaveLength(mobile ? 1 : 0);
  });

  it.each([true, false])("offers pages of an unknown size on Wi-Fi alone: %s", async (mobile) => {
    mockNetwork.mobile = mobile;
    mockChoices.mushafs.push({
      ...mushafChoice(MADINAH_1405, { status: DownloadStatus.IDLE }),
      sizeBytes: null,
    });
    await renderWithTheme(<PrintChangeNote onClose={jest.fn()} />);
    const get = screen.queryAllByRole("button", { name: i18n.t("quran.mushaf.get1405NoSize") });
    expect(get).toHaveLength(mobile ? 0 : 1);
  });

  it("names no cost with nothing to download", async () => {
    mockNetwork.mobile = true;
    await renderWithTheme(<PrintChangeNote onClose={jest.fn()} />);
    expect(screen.queryByText(i18n.t("quran.download.cellularWarning", { size }))).toBeNull();
  });

  it.each([
    ["is not offered", []],
    ["is in use", [mushafChoice(MADINAH_1405, { chosen: true })]],
  ])("has OK alone while 1405 %s", async (_case, more) => {
    mockChoices.mushafs.push(...more);
    await renderWithTheme(<PrintChangeNote onClose={jest.fn()} />);
    expect(screen.getAllByRole("button")).toHaveLength(1);
  });
});
