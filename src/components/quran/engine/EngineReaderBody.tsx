import {
  useCallback,
  useEffect,
  useEffectEvent,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Platform, useWindowDimensions, type ViewInstance } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";

import type { AudioPlayerHost } from "@/components/audio/AudioPlayer";
import type { AutoScrollControls } from "@/components/quran/engine/chrome/EngineAutoScrollControl";
import FullChrome, { type ChromeActions } from "@/components/quran/engine/chrome/FullChrome";
import PrintChangeNote from "@/components/quran/engine/chrome/PrintChangeNote";
import ReturnPill, { RETURN_ICON } from "@/components/quran/engine/chrome/ReturnPill";
import SimpleChrome from "@/components/quran/engine/chrome/SimpleChrome";
import EngineContinuous from "@/components/quran/engine/EngineContinuous";
import EngineLargeContinuous from "@/components/quran/engine/EngineLargeContinuous";
import EngineLargePage from "@/components/quran/engine/EngineLargePage";
import PageTrack from "@/components/quran/engine/PageTrack";
import {
  PageTextSizeContext,
  usePageTextSize,
} from "@/components/quran/engine/PageTextSizeContext";
import { TextRecitationProvider } from "@/components/quran/engine/TextRecitationProvider";
import EnginePageSizeChoice from "@/components/quran/engine/EnginePageSizeChoice";
import EnginePager from "@/components/quran/engine/EnginePager";
import type { AyahJump } from "@/components/quran/engine/sheet/pagePress";
import HideAyahsBar from "@/components/quran/engine/hide/HideAyahsBar";
import { HideAyahsContext, useHideAyahs } from "@/components/quran/engine/hide/useHideAyahs";
import { PageInkContext, usePageInk } from "@/components/quran/engine/hide/pageInk";
import { PaperTheme } from "@/components/quran/engine/PaperTheme";
import MushafOnPhoneRow from "@/components/quran/engine/settings/MushafOnPhoneRow";
import ViewChooser from "@/components/quran/engine/ViewChooser";
import TextPage from "@/components/quran/TextPage";
import { useFontPinch } from "@/components/quran/useFontPinch";
import VerticalTextReader from "@/components/quran/VerticalTextReader";
import { Card } from "@/components/ui/card";
import { SpokenStatus } from "@/components/ui/live-region";
import { VStack } from "@/components/ui/vstack";
import { ENGINE_AUTO_SCROLL_SPEED_PX, QURAN_THEME_COLORS, TOTAL_PAGES } from "@/constants/Quran";
import { BACK_PILL_MS, LANDING_MARK_MS } from "@/constants/QuranEngine";
import { useQuranReveal } from "@/contexts/QuranRevealContext";
import { PlatformType } from "@/enums/app";
import { DownloadStatus, MushafVersion, ScrollDirection, type QuranThemeType } from "@/enums/quran";
import {
  PAGE_ARRIVAL,
  ReaderSurface,
  ReaderView,
  ReadingMode,
  RecitationFollowLevel,
  TrayItem,
  type PageArrival,
} from "@/enums/quranReader";
import { useEngineData } from "@/hooks/useEngineData";
import { useEngineReaderLayout } from "@/hooks/useEngineReaderLayout";
import { useMeasuredFrame } from "@/hooks/useMeasuredFrame";
import { use1405Note } from "@/hooks/use1405Note";
import { useReaderPage } from "@/hooks/useReaderPage";
import { type PlaceOffer, useReadingPlace } from "@/hooks/useReadingPlace";
import { useReaderView } from "@/hooks/useReaderView";
import { useAutoScrollAwake } from "@/hooks/useAutoScrollAwake";
import { useRecitation } from "@/hooks/useRecitation";
import { useRecitationFollow } from "@/hooks/useRecitationFollow";
import { useSteady } from "@/hooks/useSteady";
import { useQuranStore } from "@/stores/quran";
import { useScreenReader } from "@/hooks/useScreenReader";
import { deriveAutoScrollPace, useQuranReaderStore } from "@/stores/quranReader";
import { useEngineOrnaments } from "@/hooks/useEngineOrnaments";
import { useEnginePageSize } from "@/hooks/useEnginePageSize";
import { useScreenLive } from "@/hooks/useScreenLive";
import { quranAudioPlayer } from "@/services/quran-audio/quranAudioPlayer";
import { getEnginePageIndex, surahForPage } from "@/services/quran-engine/engineAtlas";
import { EngineData } from "@/services/quran-engine/engineData";
import { readerDress } from "@/utils/engineDress";
import { engineThemeFor } from "@/utils/engineTheme";
import {
  engineOpensAt,
  resolveStoredPage,
  storedPageFor,
  storedPageOf,
  type AyahRef,
} from "@/utils/mushafAddress";
import { formatNumberToLocale } from "@/utils/number";
import { juzForPage } from "@/utils/juz";
import { isJump } from "@/utils/pageScrub";
import { localizedSurahName } from "@/utils/surahName";
import { ReaderLayoutMode } from "@/utils/readerSpread";
import { firstAyahShown, shownPagesOf } from "@/utils/recitationFollow";
import { selectReaderSurface } from "@/utils/readerSurface";
import type { PageTapHandler } from "@/utils/readerGestures";
import { measureInWindow } from "@/utils/measureInWindow";

export type EngineReaderBodyProps = {
  currentPage: number;
  version: MushafVersion;
  fontSize: number;
  // The image reader's pages for this edition are on the phone.
  legacyInstalled: boolean;
  // Given an engine page, the store keeps it beside the stored page.
  onPageChange: (page: number, enginePage?: number, arrival?: PageArrival) => void;
  onTap: PageTapHandler;
  // Given, the engine page draws its own bars; other surfaces keep `onTap`.
  chrome?: ChromeActions;
  // The image reader, shown until the engine data is installed.
  children: ReactNode;
};

export const ENGINE_READER_PART = {
  FRAME: "engine-reader-frame",
  GROUND: "engine-reader-ground",
} as const;

export const ENGINE_TEXT_GESTURE = {
  TAP: "engine-text-tap",
} as const;

// Text pages that turn with the finger and open the reader's controls by tap.
const TurningTextPage = ({
  page,
  jumped,
  onPageChange,
  onTap,
  onFontSizeChange,
  ...props
}: {
  page: number;
  jumped: boolean;
  quranTheme: QuranThemeType;
  width: number;
  fontSize: number;
  onPageChange: (page: number) => void;
  onTap: () => void;
  onFontSizeChange: (size: number) => void;
}) => {
  const insets = useSafeAreaInsets();
  const pinch = useFontPinch(props.fontSize, onFontSizeChange);
  const tap = Gesture.Tap()
    .withTestId(ENGINE_TEXT_GESTURE.TAP)
    .runOnJS(true)
    .requireExternalGestureToFail(pinch)
    .onEnd(onTap);
  return (
    <GestureDetector gesture={Gesture.Simultaneous(pinch, tap)}>
      <VStack flex={1}>
        <PageTrack
          unit={page}
          total={TOTAL_PAGES}
          jumped={jumped}
          width={props.width - insets.left - insets.right}
          extra={page}
          gapColor={QURAN_THEME_COLORS[props.quranTheme].canvasOuter}
          zoomed={false}
          onTurn={onPageChange}>
          {(unit, current) => <TextPage page={unit} current={current} topInset={8} {...props} />}
        </PageTrack>
      </VStack>
    </GestureDetector>
  );
};

// A place to land on: a page, or the ayah on it a jump left or reached.
type Landing = { page: number; ayah: AyahRef | null };

const EngineReaderBody = ({
  currentPage,
  version,
  fontSize,
  legacyInstalled,
  onPageChange,
  onTap,
  chrome,
  children,
}: EngineReaderBodyProps) => {
  const { t } = useTranslation();
  const reveal = useQuranReveal();
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const layout = useEngineReaderLayout();
  // The pages are sized from the reader's own measured box, so they wait for it.
  const { frame, onLayout: measureFrame } = useMeasuredFrame();
  const size = useEnginePageSize(frame);
  const setPageSize = useQuranReaderStore((s) => s.setPageSize);
  const data = useEngineData();
  const installed = data.state.status === DownloadStatus.COMPLETE;
  // Until the install check settles, no surface: the image pages and the
  // banner would flash before the engine page.
  const waits = !data.settled && !installed;
  const surface = selectReaderSurface({
    engineEnabled: true,
    engineInstalled: installed,
    legacyInstalled,
  });

  // One reading state paints the page, the text and the bars alike.
  const reading = useReaderPage();
  const scrollDirection = useQuranStore((s) => s.scrollDirection);
  const setFontSize = useQuranStore((s) => s.setFontSize);
  const continuous =
    surface === ReaderSurface.ENGINE && reading.readingMode === ReadingMode.CONTINUOUS;
  const readerView = useReaderView();
  // The chooser opens on the engine page alone; the screen holds its other
  // first-open questions until the view is kept.
  const asksView = chrome != null && surface === ReaderSurface.ENGINE && readerView.pending;
  const reportAsking = useEffectEvent((value: boolean | null) =>
    chrome?.onViewPendingChange?.(value)
  );
  useEffect(() => reportAsking(asksView), [asksView]);
  useEffect(() => () => reportAsking(null), []);
  const textScrolls =
    surface === ReaderSurface.ENGINE &&
    reading.readingMode === ReadingMode.TEXT &&
    scrollDirection === ScrollDirection.VERTICAL;
  // The views a glide moves: the page column and the scrolling text.
  const glides = continuous || textScrolls;
  const screenReader = useScreenReader();
  const savedStep = useQuranReaderStore((s) => s.pageTextStep);
  // Android's engine draws no ink past 4096 px of a page, too short for larger
  // text, so a pinched size there is not kept.
  const pinchSizesText = Platform.OS !== PlatformType.ANDROID;
  // Only a pinch changes the step, and a screen reader takes the pinch.
  const textStep = screenReader || !pinchSizesText ? 0 : savedStep;
  const setTextStep = useQuranReaderStore((s) => s.setPageTextStep);
  const { tone, scheme, theme: quranTheme } = reading;
  // The screen dresses what lies around the page in the paper painted here.
  const paints = waits || surface === ReaderSurface.ENGINE || surface === ReaderSurface.ENGINE_TEXT;
  const paper = paints ? quranTheme : null;
  const reportPaper = useEffectEvent((value: QuranThemeType | null) =>
    chrome?.onPaperChange?.(value)
  );
  useEffect(() => reportPaper(paper), [paper]);
  useEffect(() => () => reportPaper(null), []);
  const colors = useMemo(() => engineThemeFor({ tone, scheme }), [tone, scheme]);
  const ornaments = useEngineOrnaments(installed);
  const dress = useMemo(
    () => (ornaments ? readerDress(ornaments, colors.ornamentInk) : null),
    [ornaments, colors.ornamentInk]
  );

  // The engine reopens its own page while the stored page is the one it
  // wrote; a page stored elsewhere opens where its first ayah is printed.
  const index = installed ? getEnginePageIndex() : null;
  const enginePlace = useQuranStore((s) => s.enginePlace);
  const pendingAyah = useQuranStore((s) => s.pendingAyah);
  const page = index
    ? engineOpensAt(index, currentPage, version, enginePlace, pendingAyah)
    : currentPage;
  // A jump made before the index was read keeps the page it opened on.
  const keepJump = useEffectEvent(() => onPageChange(currentPage, page));
  const jumpLands = index !== null && pendingAyah?.page === currentPage && !enginePlace;
  useEffect(() => {
    if (jumpLands) keepJump();
  }, [jumpLands]);
  // The reader's own turn, which the place offer tells from a jump; the
  // store keeps it in the turn's own write, and any other write drops it.
  const turnedTo = useQuranStore((s) => s.turnedTo);
  // Each engine page written stores its edition's page in the same write.
  const writePlace = (stored: number, at: number | undefined, arrival: PageArrival) =>
    onPageChange(stored, index ? at : undefined, arrival);
  const turnTo = (next: number) => {
    const savedAs = index ? storedPageFor(index, next, version) : next;
    writePlace(savedAs, next, PAGE_ARRIVAL.TURN);
  };
  // The engine page a stored page begins on.
  const beginsOn = (stored: number) =>
    index ? resolveStoredPage(index, stored, version)?.page : undefined;
  // A jump opens its stored page where it begins, or on the engine page given.
  const jumpTo = (stored: number, at?: number) =>
    writePlace(stored, at ?? beginsOn(stored), PAGE_ARRIVAL.JUMP);
  // The text view shows the stored page itself, so its bars count those.
  const readsText = surface === ReaderSurface.ENGINE && reading.readingMode === ReadingMode.TEXT;
  const barsPage = readsText ? currentPage : page;
  const drawsText = !waits && (readsText || surface === ReaderSurface.ENGINE_TEXT);
  const textShown = paints ? drawsText : null;
  const reportText = useEffectEvent((value: boolean | null) => chrome?.onTextShownChange?.(value));
  useEffect(() => reportText(textShown), [textShown]);
  useEffect(() => () => reportText(null), []);

  // The pages with an ayah's sheet open; the follow waits while there are any.
  const [sheetsOn, setSheetsOn] = useState<readonly number[]>([]);
  const onPressOpen = useCallback(
    (p: number, open: boolean) =>
      setSheetsOn((prev) => (open ? [...prev, p] : prev.filter((other) => other !== p))),
    []
  );
  const ayahSheet = sheetsOn.length > 0;
  const reportAyahSheet = useEffectEvent((open: boolean) => chrome?.onAyahSheetChange?.(open));
  useEffect(() => reportAyahSheet(ayahSheet), [ayahSheet]);
  useEffect(() => () => reportAyahSheet(false), []);

  // Larger text shows one page at a time.
  const spread = !continuous && textStep === 0 && layout.mode === ReaderLayoutMode.SPREAD;
  // Counts jumps, so Continuous lands one to the page in view at its top.
  const [landing, setLanding] = useState(0);
  // The ayah that jump lands on, which Continuous rests where a page's first line rests.
  const [landOn, setLandOn] = useState<(Landing & { ayah: AyahRef }) | null>(null);
  const landAtTop = () => {
    setLanding((n) => n + 1);
    setLandOn(null);
  };
  // The way back after a slider or similar-ayah jump: a while, or a turn with a screen reader.
  const [backTo, setBackTo] = useState<Landing | null>(null);
  // It counts pages as the bars do, so it goes when their count changes.
  const [countedText, setCountedText] = useState(readsText);
  if (countedText !== readsText) {
    setCountedText(readsText);
    setBackTo(null);
  }
  useEffect(() => {
    if (backTo === null || screenReader) return;
    const timer = setTimeout(() => setBackTo(null), BACK_PILL_MS);
    return () => clearTimeout(timer);
  }, [backTo, screenReader]);
  // The place a Go to or the way back lands on, said aloud as it opens.
  const [landed, setLanded] = useState<Landing | null>(null);
  // Each landing mounts the line afresh, so the same page is said again.
  const [landings, setLandings] = useState(0);
  const land = (to: Landing) => {
    setLanded(to);
    setLandings((count) => count + 1);
  };
  const landedSaid =
    landed === null
      ? null
      : landed.ayah
        ? t("a11y.quran.ayahText", {
            surah: localizedSurahName(landed.ayah.surah),
            ayah: formatNumberToLocale(String(landed.ayah.ayah)),
          })
        : t("a11y.quran.pageInfo", {
            page: landed.page,
            surah: localizedSurahName(surahForPage(landed.page)),
            juz: juzForPage(landed.page),
          });
  // The ayah a jump landed on stays marked a while.
  const markedAyah = useQuranStore((s) => s.flashAyah);
  const markAyah = useQuranStore((s) => s.setFlashAyah);
  const clearMark = useQuranStore((s) => s.clearFlashAyah);
  useEffect(() => {
    if (!markedAyah) return;
    const timer = setTimeout(clearMark, LANDING_MARK_MS);
    return () => clearTimeout(timer);
  }, [markedAyah, clearMark]);

  // The saved place: kept after a stay on a page, offered back after a jump.
  const lastReadPage = useQuranStore((s) => s.lastReadPage);
  const place = useReadingPlace({
    page,
    spread,
    index,
    version,
    lastReadPage,
    storedPage: currentPage,
    turnedTo,
    screenReader,
  });
  // V1's own pages are on the phone: a default V1 with none is quran.db's.
  const readV1Pages = version === MushafVersion.V1 && legacyInstalled;
  const note = use1405Note(surface === ReaderSurface.ENGINE, readV1Pages);

  // While the reader's finger or its coast moves the Continuous column, the
  // follow waits; Pages never sets it, and leaving Continuous clears it.
  const [columnMoving, setColumnMoving] = useState(false);
  if (columnMoving && !continuous) setColumnMoving(false);
  // The page follows the reader's recitation until the reader turns away.
  const turnsPages = useQuranReaderStore((s) => s.followLevel !== RecitationFollowLevel.OFF);
  const follow = useRecitationFollow({
    page,
    spread,
    index,
    // The scrolling text follows the recited line itself.
    enabled: surface === ReaderSurface.ENGINE && !textScrolls,
    turnsPages,
    held: ayahSheet || columnMoving,
    // A followed page is not one to go back from.
    onFollow: (to) => {
      setBackTo(null);
      landAtTop();
      turnTo(to);
    },
  });
  // Going back to the recitation is the reader's own move: it ends a coast's
  // hold, so the follow finds its page and the jump stops the column.
  const locate = () => {
    setColumnMoving(false);
    follow.locate();
  };
  // Listen opens the player's sheet while its row shows; otherwise it
  // recites the pages in view.
  const listen = () => {
    if (chrome?.openPlayer?.()) return;
    const first = index && firstAyahShown(index, page, spread);
    if (first) void quranAudioPlayer.playFromHere(first.surah, first.ayah);
  };
  // The player's reader rows: the recited surah, else the first one in view.
  const recited = useRecitation();
  const [scrolling, setScrolling] = useState(false);
  const pauseScroll = useCallback(() => setScrolling(false), []);
  const legacySpeed = useQuranStore((s) => s.autoScrollSpeed);
  const savedPace = useQuranReaderStore((s) => s.autoScrollPace);
  const setPace = useQuranReaderStore((s) => s.setAutoScrollPace);
  const pace = savedPace ?? deriveAutoScrollPace(legacySpeed);
  // Reduce Motion leaves auto-scroll on, as in the 2.x reader.
  const scrollBlocked = ayahSheet || recited !== null;
  // Another tab or Home keeps the reader mounted: leaving pauses the glide,
  // and coming back leaves it paused.
  const live = useScreenLive();
  if (scrolling && (!glides || scrollBlocked || !live)) setScrolling(false);
  const autoScroll: AutoScrollControls | undefined = glides
    ? {
        pace,
        playing: scrolling && !scrollBlocked,
        disabled: scrollBlocked,
        onPlayingChange: setScrolling,
        onPaceChange: setPace,
      }
    : undefined;
  useAutoScrollAwake(autoScroll?.playing ?? false);
  const reader = {
    place: follow.place,
    locate,
    surah: index ? (recited?.surah ?? firstAyahShown(index, page, spread)?.surah ?? null) : null,
  };
  // Hide ayahs, for this visit: Full's engine pages only.
  const simple = readerView.view === ReaderView.SIMPLE;
  // Hide ayahs holds pages still; the text view and a glide move them.
  const hides = surface === ReaderSurface.ENGINE && reading.readingMode === ReadingMode.PAGES;
  const hide = useHideAyahs(shownPagesOf(page, spread), hides && !simple);
  const ink = usePageInk(shownPagesOf(page, spread));
  const toggleHide = () => {
    if (hide.hiding) return hide.showAll();
    const first = index && firstAyahShown(index, page, spread);
    if (first) hide.start(first);
  };
  const hideBar = hide.hiding ? (
    <HideAyahsBar
      onNextWord={hide.nextWord}
      onNextAyah={hide.nextAyah}
      onShowAll={hide.showAll}
      shownHere={hide.shownHere}
    />
  ) : undefined;

  // An open ayah sheet holds the bars as the chrome's own sheets do.
  const forChrome = (screenActions: ChromeActions): ChromeActions => {
    const actions = { ...screenActions, holdsBars: Boolean(screenActions.holdsBars) || ayahSheet };
    const { player } = actions;
    const withReader = player
      ? { ...actions, player: (host: AudioPlayerHost) => player(host, reader) }
      : actions;
    const withListen = withReader.openPlayer
      ? { ...withReader, tray: { ...withReader.tray, [TrayItem.LISTEN]: listen } }
      : withReader;
    return hides && !simple && index
      ? { ...withListen, tray: { ...withListen.tray, [TrayItem.HIDE]: toggleHide } }
      : withListen;
  };
  // Turns to a page as the bars count them.
  const readerTurn = (next: number) => {
    setLanded(null);
    if (readsText) {
      const opens = beginsOn(next);
      follow.turned(opens ?? next);
      return writePlace(next, opens, PAGE_ARRIVAL.TURN);
    }
    follow.turned(next);
    turnTo(next);
  };
  const jump = (stored: number, at?: number) => {
    if (glides) pauseScroll();
    landAtTop();
    const opens = at ?? beginsOn(stored) ?? stored;
    follow.turned(opens);
    jumpTo(stored, at);
    return opens;
  };
  // The saved place opens on its own engine page, stored as its ayah's page.
  const placeJump = (to: PlaceOffer) => {
    if (glides) pauseScroll();
    landAtTop();
    const savedAs = (index && storedPageOf(index, to, version)) ?? to.page;
    follow.turned(to.page);
    writePlace(savedAs, to.page, PAGE_ARRIVAL.TURN);
    land({ page: to.page, ayah: null });
  };
  // Go to hands focus back to the title, which names the new place itself.
  const goToJump = (stored: number, at?: number) => {
    jump(stored, at);
  };
  // A screen reader's next turn, by pager or slider, takes both pills with it.
  const turnPast = (next: number) => {
    if (screenReader) {
      setBackTo(null);
      place.dismiss();
    }
    readerTurn(next);
  };
  // The size comes from the page under the fingers, so that page is opened.
  const sizeFrom = useSteady((at: number, step: number) => {
    if (at !== page && step !== textStep) readerTurn(at);
    setTextStep(step);
  });
  const readerRef = useRef<ViewInstance>(null);
  const readerTop = useCallback(async () => (await measureInWindow(readerRef.current))?.y ?? 0, []);
  const textSize = usePageTextSize(textStep, page, sizeFrom, readerTop);
  const sliderTurn = (next: number) => {
    if (glides) pauseScroll();
    landAtTop();
    if (!isJump(barsPage, next, spread)) return turnPast(next);
    setBackTo({ page: barsPage, ayah: null });
    readerTurn(next);
  };
  // The footer's turner says the page it lands on, as a Go to does.
  const footerTurn = useSteady((next: number) => {
    landAtTop();
    turnPast(next);
    land({ page: next, ayah: null });
  });
  // Marks the ayah landed on and says it.
  const landedOn = (to: Landing & { ayah: AyahRef }) => {
    markAyah(to.ayah);
    land(to);
  };
  // Lands on an ayah; Continuous marks and says it once its line shows.
  const landOnAyah = (to: Landing & { ayah: AyahRef }) => {
    if (glides) pauseScroll();
    landAtTop();
    setLandOn(to);
    readerTurn(to.page);
    if (!continuous) landedOn(to);
  };
  // A similar ayah's Go to past the pages in view offers the way back to the
  // ayah it left; steady, so the pages it is handed to do not redraw with the body.
  const ayahJump = useSteady(({ from, to, page: at }: AyahJump) => {
    const left = index?.pageOf(from.surah, from.ayah) ?? page;
    landOnAyah({ page: at, ayah: to });
    if (isJump(barsPage, at, spread)) setBackTo({ page: left, ayah: from });
  });
  const goBack = (to: Landing) => {
    setBackTo(null);
    if (to.ayah) return landOnAyah({ ...to, ayah: to.ayah });
    landAtTop();
    readerTurn(to.page);
    land(to);
  };

  // One pill at a time: leaving a recitation offers the way back to it, and
  // drops the way back to the page, so it cannot return once that is done.
  if (follow.away && backTo !== null) setBackTo(null);
  const { offer } = place;
  // The pill names the offered page as the bars count it.
  const offerPage =
    offer && ((readsText && index && storedPageOf(index, offer, version)) || offer.page);
  const pill = follow.away ? (
    <ReturnPill
      label={t("quran.goto.backToRecitation")}
      icon={RETURN_ICON.RECITATION}
      onPress={locate}
    />
  ) : backTo !== null ? (
    <ReturnPill
      label={
        backTo.ayah
          ? t("quran.goto.backToAyah", {
              surah: localizedSurahName(backTo.ayah.surah),
              ayah: formatNumberToLocale(String(backTo.ayah.ayah)),
            })
          : t("quran.goto.back", { page: formatNumberToLocale(String(backTo.page)) })
      }
      icon={RETURN_ICON.PAGE}
      onPress={() => goBack(backTo)}
    />
  ) : offer && index ? (
    <ReturnPill
      label={t("quran.continue.pill", {
        surah: localizedSurahName(offer.surah),
        page: formatNumberToLocale(String(offerPage)),
      })}
      icon={RETURN_ICON.PLACE}
      onPress={() => {
        place.dismiss();
        placeJump(offer);
      }}
    />
  ) : null;
  // The 1405 note stands above any pill.
  const notice =
    note.open || pill ? (
      <VStack gap="$inline">
        {note.open ? <PrintChangeNote onClose={note.close} /> : null}
        {pill}
      </VStack>
    ) : null;

  const row = (
    <MushafOnPhoneRow
      status={data.state.status}
      progress={data.state.progress}
      sizeBytes={data.sizeBytes}
      spendsMobileData={data.spendsMobileData}
      offline={data.offline}
      resumesOnline={data.resumesOnline}
      download={data.download}
      pause={data.pause}
      remove={data.remove}
      note={surface === ReaderSurface.ENGINE_TEXT ? t("quran.engine.notDownloaded") : undefined}
    />
  );

  const pager = (tap: PageTapHandler) => {
    if (!frame) return null;
    const pageProps = {
      page,
      frame,
      pageUri: EngineData.pageUri,
      wordsUri: EngineData.wordsUri,
      colors,
      dress,
      version,
      tone,
      scheme,
      // Only the saved view picks the ayah sheet's first list, never a guess.
      view: readerView.ready ? readerView.view : undefined,
      onPageChange: turnPast,
      onPressOpen,
      onTap: tap,
      onFooterTurn: footerTurn,
    };
    if (textStep > 0) {
      const largeProps = {
        ...pageProps,
        step: textStep,
        follows: turnsPages && !ayahSheet && !follow.away,
        landing,
        landOn,
        onAyahJump: ayahJump,
      };
      return (
        <PageTextSizeContext value={textSize}>
          {continuous ? (
            <EngineLargeContinuous
              key={`${frame.width}x${frame.height}@${textStep}`}
              {...largeProps}
              onLanded={landedOn}
              pace={pace}
              playing={autoScroll?.playing ?? false}
              held={ayahSheet}
              onPause={pauseScroll}
              onMoving={setColumnMoving}
            />
          ) : (
            <EngineLargePage
              key={`${frame.width}x${frame.height}@${textStep}`}
              {...largeProps}
              jumped={turnedTo !== currentPage}
            />
          )}
        </PageTextSizeContext>
      );
    }
    const pages = continuous ? (
      <EngineContinuous
        key={`${frame.width}x${frame.height}`}
        {...pageProps}
        landing={landing}
        landOn={landOn}
        onLanded={landedOn}
        pace={pace}
        playing={autoScroll?.playing ?? false}
        held={ayahSheet}
        onPause={pauseScroll}
        onAyahJump={ayahJump}
        onMoving={setColumnMoving}
      />
    ) : (
      <EnginePager
        {...pageProps}
        layout={layout}
        pageSize={size.pageSize}
        onAyahJump={ayahJump}
        jumped={turnedTo !== currentPage}
        onPageLoad={reveal?.drawn}
      />
    );
    return (
      <PageTextSizeContext value={pinchSizesText ? textSize : null}>{pages}</PageTextSizeContext>
    );
  };

  // A swipe reads on: it keeps no place to go back to.
  const swipeText = (next: number) => {
    follow.turned(beginsOn(next) ?? next);
    onPageChange(next, undefined, PAGE_ARRIVAL.TURN);
  };
  const recitedPage = turnsPages && recited && index ? storedPageOf(index, recited, version) : null;
  const textPage = (tap: () => void) => {
    const textProps = {
      quranTheme,
      width,
      fontSize,
      onFontSizeChange: setFontSize,
      onTap: tap,
    };
    const text = textScrolls ? (
      <VerticalTextReader
        key={width}
        {...textProps}
        currentPage={currentPage}
        recitedPage={recitedPage}
        onPageChange={(next) => onPageChange(next, undefined, PAGE_ARRIVAL.TURN)}
        glide={{
          playing: autoScroll?.playing ?? false,
          pxPerSec: ENGINE_AUTO_SCROLL_SPEED_PX[pace],
          onPause: pauseScroll,
        }}
      />
    ) : (
      <TurningTextPage
        {...textProps}
        page={currentPage}
        jumped={turnedTo !== currentPage}
        onPageChange={swipeText}
      />
    );
    return <TextRecitationProvider follows={turnsPages}>{text}</TextRecitationProvider>;
  };

  // Simple's bars offer the page size where the pages take one.
  const sizeChoice =
    !continuous && !readsText && size.offered && !size.asking
      ? { value: size.pageSize, onChange: setPageSize }
      : undefined;

  // No bars until the saved view is read, so the wrong ones never flash.
  const bars = (body: (tap: PageTapHandler) => ReactNode, actions: ChromeActions) =>
    !readerView.ready ? (
      body(onTap)
    ) : simple ? (
      <SimpleChrome
        page={barsPage}
        spread={spread}
        quranTheme={quranTheme}
        onGoTo={goToJump}
        actions={forChrome(actions)}
        notice={notice}
        autoScroll={autoScroll}
        sizeChoice={sizeChoice}>
        {body}
      </SimpleChrome>
    ) : (
      <FullChrome
        page={barsPage}
        spread={spread}
        quranTheme={quranTheme}
        onTurn={sliderTurn}
        onGoTo={goToJump}
        actions={forChrome(actions)}
        notice={notice}
        mode={hideBar}
        hiding={hide.hiding}
        inkBottom={ink.inkBottom}
        scrolls={ink.scrolls}
        version={version}
        autoScroll={autoScroll}>
        {body}
      </FullChrome>
    );

  if (waits) {
    return (
      <PaperTheme quranTheme={quranTheme}>
        <VStack flex={1} testID={ENGINE_READER_PART.GROUND} />
      </PaperTheme>
    );
  }

  if (readsText) {
    if (!chrome) return textPage(onTap);
    return (
      <PaperTheme quranTheme={quranTheme}>
        {bars(textPage, chrome)}
        <ViewChooser choice={readerView} />
      </PaperTheme>
    );
  }

  if (surface === ReaderSurface.ENGINE) {
    // The pages are sized from this box: the room the bars leave the page.
    const asksPageSize = !continuous && size.asking;
    const measured = (content: ReactNode) => (
      <VStack ref={readerRef} flex={1} onLayout={measureFrame} testID={ENGINE_READER_PART.FRAME}>
        {frame && size.ready && content}
      </VStack>
    );
    // The first-open size choice draws over the page and any bars, so a tap
    // reaches it.
    const asking = (content: ReactNode) => (
      <VStack flex={1}>
        {content}
        {asksPageSize ? (
          <EnginePageSizeChoice
            value={size.pageSize}
            onChange={size.tryOut}
            onConfirm={size.confirm}
          />
        ) : null}
      </VStack>
    );
    if (!chrome) {
      return <PaperTheme quranTheme={quranTheme}>{asking(measured(pager(onTap)))}</PaperTheme>;
    }
    return (
      <PaperTheme quranTheme={quranTheme}>
        <HideAyahsContext value={hide}>
          <PageInkContext value={ink.report}>
            {asking(
              simple || continuous
                ? bars((tap) => measured(pager(tap)), chrome)
                : measured(bars(pager, chrome))
            )}
          </PageInkContext>
        </HideAyahsContext>
        <SpokenStatus key={`hide-${hide.said?.count}`} message={hide.said?.text ?? null} />
        <ViewChooser choice={readerView} held={!frame || !size.ready || asksPageSize} />
        {/* Queued behind what the screen reader says as the pill goes. */}
        <SpokenStatus key={`landing-${landings}`} message={landedSaid} queue />
      </PaperTheme>
    );
  }

  const banner = (
    <Card marginHorizontal="$4" marginTop={insets.top + 8}>
      {row}
    </Card>
  );

  if (surface === ReaderSurface.ENGINE_TEXT) {
    return (
      <VStack flex={1}>
        <PaperTheme quranTheme={quranTheme}>{banner}</PaperTheme>
        {textPage(onTap)}
      </VStack>
    );
  }

  return (
    <VStack flex={1}>
      {children}
      <VStack position="absolute" top={0} left={0} right={0} zIndex={20}>
        {banner}
      </VStack>
    </VStack>
  );
};

export default EngineReaderBody;
