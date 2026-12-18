import { LOG_EVENT } from "@/constants/LogEvents";
import { QuranDrawError } from "@/enums/quranLogging";
import { AppLogger } from "@/utils/appLogger";
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react-native";
import { DEFAULTS } from "@quran.ws/qvp-react-native";
import { State } from "react-native-gesture-handler";

import { Platform } from "react-native";

import { bodySwipeId } from "@/components/quran/engine/AndroidBodySwipe";
import EnginePage from "@/components/quran/engine/EnginePage";
import { marginSwipeId } from "@/components/quran/engine/EnginePageMarginTap";
import { ayahPressId } from "@/components/quran/engine/sheet/useAyahPress";
import { pageTapId } from "@/components/quran/engine/usePageTap";
import { AYAH_PRESS_MS, ENGINE_BAND } from "@/constants/QuranEngine";
import { PAGE_HEAD } from "@/components/quran/PageHeader";
import { PlatformType } from "@/enums/app";
import { MushafVersion } from "@/enums/quran";
import { EngineScheme, PageSide, PageTone } from "@/enums/quranReader";
import i18n from "@/localization/i18n";
import { longPressPage } from "@/test-helpers/ayahPress";
import {
  detectorTags,
  dragGesture,
  relationsAfter,
  gestureTag,
  droppedTapGesture,
  gestureConfig,
  tapGesture,
  tapLostToDrag,
  tapPagePart,
  touchTap,
  twoFingerTapGesture,
} from "@/test-helpers/pageTap";
import { getEnginePageIndex } from "@/test-helpers/engineAtlasMock";
import { qvpApi, resetQvpApi } from "@/test-helpers/qvpMock";
import { renderWithTheme } from "@/test-helpers/theme";
import { PAGE_TAP_PART, TAP_MAX_MOVE_PT, TAP_MAX_MS } from "@/utils/readerGestures";
import { readerDress } from "@/utils/engineDress";
import { engineThemeFor } from "@/utils/engineTheme";
import type { AyahRef } from "@/utils/mushafAddress";
import { localizedSurahName } from "@/utils/surahName";

jest.mock("@quran.ws/qvp-react-native", () => jest.requireActual("@/test-helpers/qvpMock"));
jest.mock("@/services/quran-engine/engineAtlas", () =>
  jest.requireActual("@/test-helpers/engineAtlasMock")
);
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

// The ayah the reader's recitation is on; none unless a row sets one.
let mockRecited: AyahRef | null = null;
jest.mock("@/hooks/useRecitation", () => ({ useRecitation: () => mockRecited }));

const SET = { id: 3, list: [], count: 0 } as never;
const colors = engineThemeFor({ tone: PageTone.NEDAA, scheme: EngineScheme.LIGHT });

const pageProps = (page: number) => ({
  page,
  pageUri: `file:///doc/quran/engine/v0.7.0/${String(page).padStart(3, "0")}.qvp`,
  wordsUri: `file:///doc/quran/engine/v0.7.0/${String(page).padStart(3, "0")}.words.json`,
  colors,
  dress: readerDress(SET, colors.ornamentInk),
  version: MushafVersion.V4,
  scheme: EngineScheme.LIGHT,
  tone: PageTone.NEDAA,
  box: { w: 430, h: 766 },
  fill: { fillHeight: true as const },
  side: PageSide.SINGLE,
});

const renderPage = (page: number, onTap?: () => void, renderPress?: () => null) =>
  renderWithTheme(<EnginePage {...pageProps(page)} onTap={onTap} renderPress={renderPress} />);

beforeEach(() => {
  resetQvpApi();
  mockRecited = null;
});

describe("EnginePage", () => {
  it.each(Object.values(PAGE_TAP_PART))(
    "hands a tap on the %s to the reader as the finger lifts",
    async (part) => {
      const onTap = jest.fn();
      await renderPage(50, onTap);
      await tapPagePart(50, part);
      expect(onTap).toHaveBeenCalledTimes(1);
    }
  );

  // The head and the page number take the gesture handler's tap; the body
  // reads raw touches, as the engine's recognizers beat any handler there.
  const MARGINS = [PAGE_TAP_PART.HEAD, PAGE_TAP_PART.FOOT];
  const body = pageTapId(50, PAGE_TAP_PART.BODY);

  it("hands a body tap to the reader while the recitation's band shows", async () => {
    mockRecited = getEnginePageIndex().firstAyahOn(50);
    const onTap = jest.fn();
    await renderPage(50, onTap);
    const bands = screen.getByTestId("qvp-page-view").props.highlights;
    expect(bands).toEqual([expect.objectContaining({ id: ENGINE_BAND.RECITATION })]);
    await touchTap(body);
    expect(onTap).toHaveBeenCalledTimes(1);
  });

  it("hands a tap on the body to the reader once, with no gesture handler tap", async () => {
    const onTap = jest.fn();
    await renderPage(50, onTap);
    expect(() => gestureConfig(body)).toThrow();
    await touchTap(body);
    expect(onTap).toHaveBeenCalledTimes(1);
  });

  it("takes no tap on the body from a finger that slides: a drag, swipe or pan", async () => {
    const onTap = jest.fn();
    await renderPage(50, onTap);
    await touchTap(body, { movedPt: TAP_MAX_MOVE_PT });
    expect(onTap).not.toHaveBeenCalled();
    await touchTap(body);
    expect(onTap).toHaveBeenCalledTimes(1);
  });

  it("takes no tap on the body from a finger held for the tap time", async () => {
    const onTap = jest.fn();
    await renderPage(50, onTap);
    await touchTap(body, { heldMs: TAP_MAX_MS });
    expect(onTap).not.toHaveBeenCalled();
  });

  it("times a body tap by its events, not by a busy JS thread", async () => {
    const onTap = jest.fn();
    let clock = 0;
    const jsClock = jest.spyOn(Date, "now").mockImplementation(() => (clock += TAP_MAX_MS));
    await renderPage(50, onTap);
    await touchTap(body);
    jsClock.mockRestore();
    expect(onTap).toHaveBeenCalledTimes(1);
  });

  it("takes no tap on the body from two fingers: a pinch", async () => {
    const onTap = jest.fn();
    await renderPage(50, onTap);
    await touchTap(body, { fingers: 2 });
    expect(onTap).not.toHaveBeenCalled();
    await touchTap(body);
    expect(onTap).toHaveBeenCalledTimes(1);
  });

  it("takes no tap on the body from a touch the system cancels", async () => {
    const onTap = jest.fn();
    await renderPage(50, onTap);
    const view = screen.getByTestId(body);
    await act(() => {
      fireEvent(view, "touchStart", { nativeEvent: { pageX: 0, pageY: 0, touches: [{}] } });
      fireEvent(view, "touchCancel", { nativeEvent: { pageX: 0, pageY: 0, touches: [] } });
      fireEvent(view, "touchEnd", { nativeEvent: { pageX: 0, pageY: 0, touches: [] } });
    });
    expect(onTap).not.toHaveBeenCalled();
  });

  it.each(MARGINS)(
    "turns on a drag on the %s, outside the body, and takes no tap from it",
    async (part) => {
      const onTap = jest.fn();
      const onSwipe = jest.fn();
      const relations = await relationsAfter(() =>
        renderWithTheme(<EnginePage {...pageProps(50)} onTap={onTap} onSwipe={onSwipe} />)
      );
      // The body sees none of a band's raw touches: the band is no child of it.
      const band = pageTapId(50, part);
      expect(within(screen.getByTestId(body)).queryByTestId(band)).toBeNull();
      // One detector races the band's tap and drag: the drag cancels the tap.
      const swipe = marginSwipeId(50, part);
      expect(detectorTags(band)).toEqual(
        expect.arrayContaining([gestureTag(swipe), gestureTag(band)])
      );
      // A race: neither waits for the other, and neither runs with it.
      for (const tag of [gestureTag(swipe), gestureTag(band)])
        expect(relations.get(tag)).toMatchObject({ waitFor: [], simultaneousHandlers: [] });
      await tapLostToDrag(band, swipe, DEFAULTS.SWIPE_DISTANCE);
      expect(onSwipe).toHaveBeenCalledWith(1);
      expect(onTap).not.toHaveBeenCalled();
    }
  );

  it("takes no tap on the body without a reader", async () => {
    await renderPage(50);
    expect(screen.getByTestId(body).props.onTouchEnd).toBeUndefined();
  });

  const DROPPED = [
    ["fails", State.FAILED],
    ["is cancelled", State.CANCELLED],
  ] as const;
  const MARGIN_DROPS = MARGINS.flatMap((part) =>
    DROPPED.map(([how, end]) => [part, how, end] as const)
  );

  it.each(MARGIN_DROPS)("takes no tap on the %s from a touch that %s", async (part, _how, end) => {
    const onTap = jest.fn();
    await renderPage(50, onTap);
    await droppedTapGesture(pageTapId(50, part), end);
    expect(onTap).not.toHaveBeenCalled();
    // The next touch is a tap again.
    await tapGesture(pageTapId(50, part));
    expect(onTap).toHaveBeenCalledTimes(1);
  });

  it("takes no tap from the engine, which waits out its own double tap", async () => {
    await renderPage(50, jest.fn());
    const view = screen.getByTestId("qvp-page-view");
    expect(view.props.onEmptyTap).toBeUndefined();
    expect(view.props.onWordTap).toBeUndefined();
    expect(view.props.onDecorationTap).toBeUndefined();
  });

  it.each(MARGINS)("counts only a short, still touch on the %s as a tap", async (part) => {
    await renderPage(50, jest.fn());
    expect(gestureConfig(pageTapId(50, part))).toMatchObject({
      enabled: true,
      // The handler keeps the native names of maxDuration and maxDistance.
      maxDurationMs: TAP_MAX_MS,
      maxDist: TAP_MAX_MOVE_PT,
    });
  });

  it.each(MARGINS)("takes no tap on the %s from a touch of two fingers", async (part) => {
    const onTap = jest.fn();
    await renderPage(50, onTap);
    await twoFingerTapGesture(pageTapId(50, part));
    expect(onTap).not.toHaveBeenCalled();
    // The next touch of one finger is a tap again.
    await tapGesture(pageTapId(50, part));
    expect(onTap).toHaveBeenCalledTimes(1);
  });

  it("takes a touch held for the press time as a press, and a short one as a tap", async () => {
    const onTap = jest.fn();
    await renderPage(50, onTap, () => null);
    // The handlers time the touch natively; their limits decide which one ends.
    const HELD_MS = AYAH_PRESS_MS;
    const SHORT_MS = 200;
    expect(gestureConfig(ayahPressId(50))).toMatchObject({ minDurationMs: HELD_MS });
    expect(HELD_MS).toBeGreaterThan(TAP_MAX_MS);
    expect(SHORT_MS).toBeLessThanOrEqual(TAP_MAX_MS);
    expect(SHORT_MS).toBeLessThan(HELD_MS);

    await longPressPage(50);
    expect(qvpApi.hitTestView).toHaveBeenCalledTimes(1);
    expect(onTap).not.toHaveBeenCalled();

    await touchTap(body);
    expect(onTap).toHaveBeenCalledTimes(1);
    expect(qvpApi.hitTestView).toHaveBeenCalledTimes(1);
  });

  it.each(MARGINS)("takes no tap on the %s without a reader", async (part) => {
    await renderPage(50);
    expect(gestureConfig(pageTapId(50, part))).toMatchObject({ enabled: false });
  });

  // The engine fits the page back on its own double tap when no handler
  // takes it; a gesture handler's would cancel the second tap's touches.
  it("leaves a double tap to the engine", async () => {
    await renderPage(50, jest.fn());
    const view = screen.getByTestId("qvp-page-view", { includeHiddenElements: true });
    expect(view.props.onDoubleTap).toBeUndefined();
  });

  it("adds nothing for a screen reader around the head and the page number", async () => {
    await renderPage(50, jest.fn());
    for (const part of [PAGE_TAP_PART.HEAD, PAGE_TAP_PART.FOOT]) {
      const margin = screen.getByTestId(pageTapId(50, part));
      expect(margin).toHaveProp("accessible", false);
      // Android would still make it a focus stop for TalkBack and keys.
      expect(margin).toHaveProp("focusable", false);
      expect(margin.props.accessibilityRole).toBeUndefined();
    }
  });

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

  // Both native bridges send the quarter's name in snake case.
  const NATIVE_RUB = "rubu_al_hizb";

  it("adds the plaque on a page that opens a hizb quarter", async () => {
    qvpApi.divisions.mockResolvedValue([
      { division: "hizb", number: 1, surah: 2, ayah: 26, line: 5, ayahIndex: 0 },
      { division: NATIVE_RUB, number: 2, surah: 2, ayah: 26, line: 5, ayahIndex: 0 },
    ]);
    await renderPage(5);
    await waitFor(() => expect(screen.getByText("page 5 rub 2")).toBeTruthy());
  });

  it("reads the plaque again when the engine loads the same page anew", async () => {
    const quarter = [
      { division: NATIVE_RUB, number: 2, surah: 2, ayah: 26, line: 5, ayahIndex: 0 },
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

describe("EnginePage asked to place a landing", () => {
  it("reports no line when its page fails to load, even if logging throws", async () => {
    const log = jest.spyOn(AppLogger, "event").mockImplementationOnce(() => {
      throw new Error("log unavailable");
    });
    // The page never answers the measure, so only the failure can report.
    qvpApi.ayahs.mockReturnValue(new Promise(() => {}));
    const onLandingShift = jest.fn();
    await renderWithTheme(
      <EnginePage
        {...pageProps(5)}
        landingAyah={{ surah: 2, ayah: 30 }}
        onLandingShift={onLandingShift}
      />
    );
    const view = screen.getByTestId("qvp-page-view");
    await act(async () => view.props.onError({ message: "no page data" }));
    expect(onLandingShift.mock.calls).toEqual([[null]]);
    expect(log).toHaveBeenCalledWith(LOG_EVENT.QURAN_DRAW_FAILED, {
      kind: QuranDrawError.ENGINE,
      page: 5,
      line: 0,
      surah: 2,
      ayah: 30,
    });
    log.mockRestore();
  });

  it("logs a page load failure without a landing", async () => {
    const log = jest.spyOn(AppLogger, "event").mockImplementationOnce(() => {
      throw new Error("log unavailable");
    });
    await renderPage(5);
    const view = screen.getByTestId("qvp-page-view");
    await act(async () => view.props.onError?.({ message: "no page data" }));
    expect(log).toHaveBeenCalledWith(LOG_EVENT.QURAN_DRAW_FAILED, {
      kind: QuranDrawError.ENGINE,
      page: 5,
      line: 0,
      surah: 0,
      ayah: 0,
    });
    log.mockRestore();
  });
});

describe("EnginePage body swipe on Android", () => {
  const renderSwiping = async (onTap = jest.fn()) => {
    const onSwipe = jest.fn();
    await renderWithTheme(
      <EnginePage {...pageProps(50)} onTap={onTap} onSwipe={onSwipe} renderPress={() => null} />
    );
    return { onTap, onSwipe };
  };

  it("turns on a drag across the body, in the foot strip's order", async () => {
    jest.replaceProperty(Platform, "OS", PlatformType.ANDROID);
    const { onSwipe } = await renderSwiping();
    await dragGesture(bodySwipeId(50), DEFAULTS.SWIPE_DISTANCE, State.END);
    await dragGesture(bodySwipeId(50), -DEFAULTS.SWIPE_DISTANCE, State.END);
    expect(onSwipe.mock.calls).toEqual([[1], [-1]]);
  });

  it("leaves the body's tap and long-press to the page", async () => {
    jest.replaceProperty(Platform, "OS", PlatformType.ANDROID);
    const { onTap, onSwipe } = await renderSwiping();
    await longPressPage(50);
    expect(qvpApi.hitTestView).toHaveBeenCalledTimes(1);
    await touchTap(pageTapId(50, PAGE_TAP_PART.BODY));
    expect(onTap).toHaveBeenCalledTimes(1);
    expect(onSwipe).not.toHaveBeenCalled();
  });

  it("adds nothing on iOS, where the engine's own flick turns", async () => {
    jest.replaceProperty(Platform, "OS", PlatformType.IOS);
    await renderSwiping();
    expect(gestureConfig(bodySwipeId(50))).toMatchObject({ enabled: false });
  });
});
