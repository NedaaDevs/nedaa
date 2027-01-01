import { act, screen, userEvent } from "@testing-library/react-native";

import EngineLibraryRow from "@/components/quran/engine/settings/EngineLibraryRow";
import { DownloadStatus } from "@/enums/quran";
import { EngineMushaf } from "@/enums/quranReader";
import type { EngineMushafChoice } from "@/hooks/useEngineMushafs";
import i18n from "@/localization/i18n";
import { mushafChoice } from "@/test-helpers/engineMushafChoices";
import { renderWithTheme } from "@/test-helpers/theme";

jest.mock("@/hooks/useEngineData", () => ({
  useEngineData: () => ({
    state: { status: jest.requireActual("@/enums/quran").DownloadStatus.COMPLETE, progress: 1 },
    sizeBytes: null,
    savedBytes: null,
    spendsMobileData: false,
    offline: false,
    resumesOnline: true,
    download: jest.fn(),
    pause: jest.fn(),
    remove: jest.fn(),
  }),
}));
const mockChoices: { mushafs: EngineMushafChoice[] } = { mushafs: [] };
const mockRemove = jest.fn();
jest.mock("@/hooks/useEngineMushafs", () => ({
  useEngineMushafs: () => ({ ...mockChoices, remove: mockRemove }),
}));
jest.mock("@/services/quran-download", () => ({ QuranDownload: {} }));

const { MADINAH_1441, MADINAH_1405 } = EngineMushaf;
const t = i18n.t.bind(i18n);
const NAME_1441 = t("quran.mushaf.name1441");
const NAME_1405 = t("quran.version.v1");
const deletes = () => screen.queryAllByRole("button", { name: t("common.delete") });
const focusHead = jest.fn();
const renderLibrary = () =>
  renderWithTheme(<EngineLibraryRow onClose={jest.fn()} focusHead={focusHead} />);

beforeEach(() => jest.clearAllMocks());

describe("EngineLibraryRow", () => {
  it("lists each mushaf on the phone, and deletes the one asked for", async () => {
    mockChoices.mushafs = [
      mushafChoice(MADINAH_1441, { chosen: true }),
      mushafChoice(MADINAH_1405),
    ];
    await renderLibrary();
    expect(screen.getByText(NAME_1441)).toBeOnTheScreen();
    expect(screen.getByText(NAME_1405)).toBeOnTheScreen();
    await userEvent.press(deletes()[1]);
    expect(
      screen.getByText(t("quran.settings.deleteMessage", { name: NAME_1405 }))
    ).toBeOnTheScreen();
    let gone = () => {};
    mockRemove.mockReturnValue(new Promise<void>((done) => (gone = done)));
    await userEvent.press(deletes()[1]);
    expect(mockRemove).toHaveBeenCalledTimes(1);
    expect(mockRemove).toHaveBeenCalledWith(MADINAH_1405);
    // The row takes focus back as its ask closes, and leaves with its pages;
    // only then does focus go to what stays.
    expect(focusHead).not.toHaveBeenCalled();
    await act(async () => gone());
    expect(focusHead).toHaveBeenCalledTimes(1);
  });

  it("leaves a mushaf still to download to the choice above", async () => {
    mockChoices.mushafs = [
      mushafChoice(MADINAH_1441, { chosen: true }),
      mushafChoice(MADINAH_1405, { status: DownloadStatus.IDLE }),
    ];
    await renderLibrary();
    expect(screen.getByText(NAME_1441)).toBeOnTheScreen();
    expect(screen.queryByText(NAME_1405)).toBeNull();
  });

  it.each([
    ["one mushaf is offered", [mushafChoice(MADINAH_1441, { chosen: true })]],
    [
      "neither is on the phone",
      [
        mushafChoice(MADINAH_1441, { chosen: true, status: DownloadStatus.IDLE }),
        mushafChoice(MADINAH_1405, { status: DownloadStatus.IDLE }),
      ],
    ],
  ])("has a single row when %s", async (_case, mushafs) => {
    mockChoices.mushafs = mushafs;
    await renderLibrary();
    expect(screen.getByText(t("quran.engine.onPhone"))).toBeOnTheScreen();
    expect(screen.queryByText(NAME_1441)).toBeNull();
  });
});
