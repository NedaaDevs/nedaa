import { act, fireEvent, screen, waitFor, within } from "@testing-library/react-native";

import EnginePage from "@/components/quran/engine/EnginePage";
import { PAGE_HEAD } from "@/components/quran/PageHeader";
import { MushafVersion } from "@/enums/quran";
import { EngineScheme, PageTone } from "@/enums/quranReader";
import i18n from "@/localization/i18n";
import { qvpApi, resetQvpApi } from "@/test-helpers/qvpMock";
import { renderWithTheme } from "@/test-helpers/theme";
import { readerDress } from "@/utils/engineDress";
import { engineThemeFor } from "@/utils/engineTheme";
import { localizedSurahName } from "@/utils/surahName";

jest.mock("@quran.ws/qvp-react-native", () => jest.requireActual("@/test-helpers/qvpMock"));
jest.mock("@/services/quran-engine/engineAtlas", () => ({
  getEnginePageIndex: () => {
    const { pageIndexFromAtlas } = jest.requireActual("@/utils/mushafAddress");
    return pageIndexFromAtlas(jest.requireActual("@/utils/__tests__/fixtures/engine/atlas.json"));
  },
}));
// The cartouche and the plaque are the image reader's component; this suite checks what
// the engine page hands it.
jest.mock("@/components/quran/PageNumber", () => {
  const { Text: MockText } = jest.requireActual("react-native");
  return {
    __esModule: true,
    default: ({ page, rub }: { page: number; rub?: number | null }) => (
      <MockText testID="page-holder">{`page ${page} rub ${rub ?? "none"}`}</MockText>
    ),
  };
});

const SET = { id: 3, list: [], count: 0 } as never;
const colors = engineThemeFor({ tone: PageTone.NEDAA, scheme: EngineScheme.LIGHT });

const renderPage = (page: number) =>
  renderWithTheme(
    <EnginePage
      page={page}
      pageUri={`file:///doc/quran/engine/v0.7.0/${String(page).padStart(3, "0")}.qvp`}
      wordsUri={`file:///doc/quran/engine/v0.7.0/${String(page).padStart(3, "0")}.words.json`}
      colors={colors}
      dress={readerDress(SET, colors.ornamentInk)}
      version={MushafVersion.V4}
      scheme={EngineScheme.LIGHT}
      tone={PageTone.NEDAA}
      box={{ w: 430, h: 766 }}
      fill={{ fillHeight: true }}
      side="single"
    />
  );

beforeEach(resetQvpApi);

describe("EnginePage", () => {
  it("draws the page with its data, colours and dress", async () => {
    await renderPage(2);
    const view = screen.getByTestId("qvp-page-view");
    expect(view.props.pageUri).toMatch(/002\.qvp$/);
    expect(view.props.wordsUri).toMatch(/002\.words\.json$/);
    expect(view.props.paperColor).toBe("#F5F7FA");
    expect(view.props.defaultInk).toBe("#1C1C1C");
    expect(view.props.dress.pageFrame).toBeNull();
    expect(view.props.dress.lineArt).toBe(true);
    expect(view.props.zoomEnabled).toBe(true);
  });

  it("names the page, its surah and its juz to a screen reader", async () => {
    await renderPage(50);
    const view = screen.getByLabelText(
      i18n.t("a11y.quran.pageInfo", { page: 50, surah: localizedSurahName(3), juz: 3 })
    );
    expect(view.props.accessibilityRole).toBe("image");
  });

  it("heads the page with the surah and juz names, for the eye only", async () => {
    await renderPage(50);
    const head = screen.getByTestId(PAGE_HEAD, { includeHiddenElements: true });
    expect(within(head).getAllByText(/.+/, { includeHiddenElements: true })).toHaveLength(2);
    // The page view speaks the page, its surah and its juz once.
    expect(head.props.accessibilityElementsHidden).toBe(true);
    expect(head.props.importantForAccessibility).toBe("no-hide-descendants");
    expect(screen.queryByTestId(PAGE_HEAD)).toBeNull();
  });

  it("shows the page number in the cartouche", async () => {
    await renderPage(2);
    await waitFor(() => expect(screen.getByText("page 2 rub none")).toBeTruthy());
  });

  it("adds the plaque on a page that opens a hizb quarter", async () => {
    qvpApi.divisions.mockResolvedValue([
      { division: "hizb", number: 1, surah: 2, ayah: 26, line: 5, ayahIndex: 0 },
      { division: "rubuAlHizb", number: 2, surah: 2, ayah: 26, line: 5, ayahIndex: 0 },
    ]);
    await renderPage(5);
    await waitFor(() => expect(screen.getByText("page 5 rub 2")).toBeTruthy());
  });

  it("reads the plaque again when the engine loads the same page anew", async () => {
    const quarter = [
      { division: "rubuAlHizb", number: 2, surah: 2, ayah: 26, line: 5, ayahIndex: 0 },
    ];
    qvpApi.divisions.mockResolvedValue(quarter);
    await renderPage(5);
    await waitFor(() => expect(screen.getByText("page 5 rub 2")).toBeTruthy());

    // A view mounted again is laid out before its load: it has no page yet.
    const view = screen.getByTestId("qvp-page-view");
    qvpApi.divisions.mockRejectedValueOnce(new Error("has no page loaded"));
    await fireEvent(view, "layout", {
      nativeEvent: { layout: { x: 0, y: 0, width: 430, height: 700 } },
    });
    await waitFor(() => expect(screen.getByText("page 5 rub none")).toBeTruthy());

    await act(async () => view.props.onPageLoad({ page: 5, width: 345, height: 550, loadMs: 1 }));
    await waitFor(() => expect(screen.getByText("page 5 rub 2")).toBeTruthy());
  });
});
