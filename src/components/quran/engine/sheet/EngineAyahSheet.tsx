import * as Clipboard from "expo-clipboard";
import { BookOpen, ListMusic, Palette, Repeat, Repeat2 } from "lucide-react-native";
import { use, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Gesture } from "react-native-gesture-handler";

import BookmarkRibbons from "@/components/quran/engine/sheet/BookmarkRibbons";
import HighlightPicker from "@/components/quran/engine/sheet/HighlightPicker";
import { PLAY_SCOPE, type PlayScope } from "@/components/quran/engine/sheet/ayahActions";
import QuickActions from "@/components/quran/engine/sheet/QuickActions";
import { RepeatPanel } from "@/components/quran/engine/sheet/RepeatPanel";
import SimpleActions from "@/components/quran/engine/sheet/SimpleActions";
import type { AyahJump, AyahPress } from "@/components/quran/engine/sheet/pagePress";
import { PressedSideContext } from "@/components/quran/engine/sheet/pressHost";
import { useAyahTajweed } from "@/components/quran/engine/sheet/useAyahTajweed";
import AyahSubView from "@/components/quran/sheets/AyahSubView";
import ShareImageSheet from "@/components/quran/sheets/ShareImageSheet";
import { buildTajweedCards } from "@/components/quran/tajweed-cards";
import {
  Actionsheet,
  ActionsheetContent,
  ActionsheetFrame,
  ActionsheetTitle,
} from "@/components/ui/actionsheet";
import { DIALOG_HALF } from "@/components/ui/actionsheet/presentation";
import { ErrorLine } from "@/components/ui/error-line";
import { ListGroup } from "@/components/ui/list-group";
import { LIST_ROW_VARIANT, ListRow } from "@/components/ui/list-row";
import { BackLink } from "@/components/ui/screen-header/back-link";
import { Section } from "@/components/ui/section";
import { Text } from "@/components/ui/text";
import { TextAction } from "@/components/ui/text-action";
import { VStack } from "@/components/ui/vstack";
import { QURAN_TEXT_FONT } from "@/constants/Quran";
import { SECTION_KIND } from "@/constants/Section";
import { AyahSubViewKind, type QuranThemeType } from "@/enums/quran";
import { PageSide, ReaderView } from "@/enums/quranReader";
import { useCanRepeat } from "@/hooks/useCanRepeat";
import { QuranContentDB } from "@/services/quran-content-db";
import { getEngineAyahsIn, getEnginePageIndex } from "@/services/quran-engine/engineAtlas";
import { quranAudioPlayer } from "@/services/quran-audio/quranAudioPlayer";
import { SAJDA_AYAHS } from "@/services/guide-content";
import { useQuranStore } from "@/stores/quran";
import { useHighlightStore } from "@/stores/quranHighlights";
import type { MutashabihatGroup } from "@/types/mutashabihat";
import { AppLogger } from "@/utils/appLogger";
import { ayahShareText, shareAyahText } from "@/utils/ayahShare";
import { formatNumberToLocale } from "@/utils/number";
import { localizedSurahName } from "@/utils/surahName";

// Half the screen to read the actions; most of it for a sub-view's list.
const SNAP_POINTS = [50, 90];
// Over two pages, the half the pressed ayah is not in.
const HALF_AWAY = {
  [PageSide.RIGHT]: DIALOG_HALF.LEFT,
  [PageSide.LEFT]: DIALOG_HALF.RIGHT,
  [PageSide.SINGLE]: undefined,
} as const satisfies Record<PageSide, unknown>;
// The pressed word in the Quran text face, right to left in any language.
const WORD_FONT = { fontFamily: QURAN_TEXT_FONT, writingDirection: "rtl" } as const;
// A downward drag past this, or this fast, leaves a sub-view.
const BACK_DRAG = { distance: 96, velocity: 700 };

const log = AppLogger.create("quran-engine");

type Props = {
  target: AyahPress;
  quranTheme: QuranThemeType;
  onClose: () => void;
  // Opens the engine page that prints another ayah.
  onGoTo?: (jump: AyahJump) => void;
  // The Simple view opens on four rows; the full list waits behind More.
  view?: ReaderView;
};

// Text and the stored page come from quran.db, as the page reader keeps them.
type AyahData = { text: string; page: number };

// What the sheet shows in place of its actions.
const PANEL = { ACTIONS: "actions", RIBBONS: "ribbons", REPEAT: "repeat" } as const;
// The sub-views the engine opens.
const SUB_VIEW = {
  MUTASHABIHAT: AyahSubViewKind.MUTASHABIHAT,
  TAJWEED: AyahSubViewKind.TAJWEED,
  SAJDA: AyahSubViewKind.SAJDA,
} as const;
type Panel = (typeof PANEL)[keyof typeof PANEL] | (typeof SUB_VIEW)[keyof typeof SUB_VIEW];

// The ayah sheet of an engine page: actions, highlight, then listen and study.
const EngineAyahSheet = ({
  target,
  quranTheme,
  onClose,
  onGoTo,
  view = ReaderView.FULL,
}: Props) => {
  const { t } = useTranslation();
  const { surah, ayah, word } = target;
  const side = use(PressedSideContext);
  // A single page spans the fold, so either half would do.
  const foldHalf = HALF_AWAY[side] ?? DIALOG_HALF.LEFT;
  const version = useQuranStore((s) => s.currentVersion);
  const highlight = useHighlightStore((s) =>
    s.highlights.find((h) => h.surah === surah && h.ayah === ayah)
  );
  const toggleHighlight = useHighlightStore((s) => s.toggleHighlight);
  const [data, setData] = useState<AyahData | null>(null);
  const [group, setGroup] = useState<MutashabihatGroup | null>(null);
  const [panel, setPanel] = useState<Panel>(PANEL.ACTIONS);
  const [sharing, setSharing] = useState(false);
  // The last play did not start: the sheet stays open and says so.
  const [playFailed, setPlayFailed] = useState(false);
  // Counts plays; only the latest may report, since a newer one ends the last.
  const plays = useRef(0);
  // Once unmounted, no pending play may close the sheet or show its error.
  useEffect(
    () => () => {
      plays.current++;
    },
    []
  );
  // Outside the Simple view the full list shows; in it, once More is pressed.
  const [more, setMore] = useState(false);
  const full = view !== ReaderView.SIMPLE || more;
  // quran.db would not answer: the actions that need the ayah stay off.
  const [unread, setUnread] = useState(false);
  // Bumped by Try again to read quran.db once more.
  const [attempt, setAttempt] = useState(0);
  // Repeat shows once the reader's reciter is known to have ayah files.
  const canRepeat = useCanRepeat();
  const ayahsIn = getEngineAyahsIn();

  // The sheet mounts per press, so the loads run per ayah and per Try again.
  useEffect(() => {
    let live = true;
    const loadAyah = async () => {
      try {
        const d = await QuranContentDB.getAyah(surah, ayah);
        if (!d) throw new Error("no row");
        if (live) setData({ text: d.text, page: d.page });
      } catch (error) {
        if (live) setUnread(true);
        log.w("Sheet", `Ayah ${surah}:${ayah} not read: ${String(error)}`);
      }
    };
    // Without its group the sheet only leaves out the similar-verses row.
    const loadGroup = async () => {
      try {
        const g = await QuranContentDB.getMutashabihatGroupForAyah(surah, ayah);
        if (live) setGroup(g);
      } catch (error) {
        log.w("Sheet", `Similar verses of ${surah}:${ayah} not read: ${String(error)}`);
      }
    };
    void loadAyah();
    void loadGroup();
    return () => {
      live = false;
    };
  }, [surah, ayah, attempt]);

  const readAgain = () => {
    setUnread(false);
    setAttempt((n) => n + 1);
  };

  const surahName = localizedSurahName(surah);
  const ayahRef = formatNumberToLocale(String(ayah));
  const similar = group && group.members.length > 1 ? group : null;
  const isSajda = SAJDA_AYAHS.some((s) => s.surah === surah && s.ayah === ayah);
  const tajweed = useAyahTajweed(surah, ayah);
  // The rule list's cards, so the count matches what the list shows.
  const tajweedCount = buildTajweedCards(tajweed, t).length;

  const backToActions = () => setPanel(PANEL.ACTIONS);
  const backDrag = Gesture.Pan()
    .activeOffsetY(10)
    .failOffsetY(-10)
    .runOnJS(true)
    .onEnd((e) => {
      if (e.translationY > BACK_DRAG.distance || e.velocityY > BACK_DRAG.velocity) {
        backToActions();
      }
    });

  // Takes the call itself: the player's methods need their instance.
  // The sheet closes only once the player says the ayahs play.
  const play = async (start: () => Promise<boolean>) => {
    setPlayFailed(false);
    const asked = ++plays.current;
    const started = await start().catch((error: unknown) => {
      log.w("Sheet", `Play from ${surah}:${ayah} failed: ${String(error)}`);
      return false;
    });
    if (asked !== plays.current) return;
    if (started) onClose();
    else setPlayFailed(true);
  };
  // A quick Play starts the ayah alone or the surah on from it, by the view.
  const playIn = (scope: PlayScope) =>
    void play(() =>
      scope === PLAY_SCOPE.FROM_HERE
        ? quranAudioPlayer.playFromHere(surah, ayah)
        : quranAudioPlayer.playAyah(surah, ayah)
    );
  // The ayah as plain text, the same for Copy and Share.
  const ayahText = data ? ayahShareText({ text: data.text, surahName, ayahRef }) : null;
  // True only once the clipboard holds the text.
  const copyAyah = async () => ayahText !== null && Clipboard.setStringAsync(ayahText);
  // True only once the reader shares it; the sheet stays open either way.
  const shareText = async () => ayahText !== null && shareAyahText(ayahText);
  const copyWord = word ? () => Clipboard.setStringAsync(word) : null;
  // An ayah the engine cannot place keeps the sheet open on its list.
  const goTo = (s: number, a: number) => {
    const page = getEnginePageIndex()?.pageOf(s, a) ?? null;
    if (page === null) {
      log.w("Sheet", `No engine page for ${s}:${a}`);
      return;
    }
    onGoTo?.({ from: { surah, ayah }, to: { surah: s, ayah: a }, page });
    onClose();
  };

  const title = t("quran.ayahSheet.title", { surah: surahName, ayah: ayahRef });
  const heading = (text: string) => (
    <ActionsheetTitle>
      <Text size="md" bold typography="title" color="$fg">
        {text}
      </Text>
    </ActionsheetTitle>
  );

  const header = (
    <VStack gap="$1">
      {heading(title)}
      {full && word ? (
        <Text size="sm" color="$muted">
          {t("quran.ayahSheet.wordLabel")}{" "}
          <Text size="md" color="$fg" style={WORD_FONT}>
            {word}
          </Text>
        </Text>
      ) : null}
      {playFailed ? <ErrorLine message={t("quran.ayahSheet.playFailed")} announce /> : null}
      {unread ? (
        <VStack gap="$2" alignItems="flex-start">
          <ErrorLine message={t("quran.db.error")} announce />
          <TextAction label={t("quran.db.retry")} onPress={readAgain} />
        </VStack>
      ) : null}
    </VStack>
  );

  const actions = (
    <VStack gap="$4">
      {header}
      <QuickActions
        ready={data !== null}
        onPlay={playIn}
        onBookmark={() => setPanel(PANEL.RIBBONS)}
        onCopyAyah={copyAyah}
        onCopyWord={copyWord}
        onShareText={shareText}
        onShareImage={() => setSharing(true)}
      />
      <HighlightPicker
        selected={highlight?.color ?? null}
        quranTheme={quranTheme}
        ready={data !== null}
        onPick={(color) => data && toggleHighlight(surah, ayah, data.page, color)}
      />
      <Section title={t("quran.ayahSheet.listen")} kind={SECTION_KIND.LABEL}>
        <ListGroup>
          <ListRow
            variant={LIST_ROW_VARIANT.GROUPED}
            icon={ListMusic}
            title={t("quran.listen.playFromHere")}
            onPress={() => void play(() => quranAudioPlayer.playFromHere(surah, ayah))}
          />
          {canRepeat && ayahsIn ? (
            <ListRow
              variant={LIST_ROW_VARIANT.GROUPED}
              icon={Repeat}
              title={t("quran.repeat.thisAyah")}
              onPress={() => setPanel(PANEL.REPEAT)}
            />
          ) : null}
        </ListGroup>
      </Section>
      {similar || isSajda || tajweedCount > 0 ? (
        <Section title={t("quran.ayahSheet.study")} kind={SECTION_KIND.LABEL}>
          <ListGroup>
            {similar ? (
              <ListRow
                variant={LIST_ROW_VARIANT.GROUPED}
                icon={Repeat2}
                title={t("quran.mutashabihat.row")}
                value={formatNumberToLocale(String(similar.members.length))}
                onPress={() => setPanel(SUB_VIEW.MUTASHABIHAT)}
              />
            ) : null}
            {tajweedCount > 0 ? (
              <ListRow
                variant={LIST_ROW_VARIANT.GROUPED}
                icon={Palette}
                title={t("quran.tajweed.row")}
                value={formatNumberToLocale(String(tajweedCount))}
                onPress={() => setPanel(SUB_VIEW.TAJWEED)}
              />
            ) : null}
            {isSajda ? (
              <ListRow
                variant={LIST_ROW_VARIANT.GROUPED}
                icon={BookOpen}
                title={t("quran.guide.sajda.about.title")}
                onPress={() => setPanel(SUB_VIEW.SAJDA)}
              />
            ) : null}
          </ListGroup>
        </Section>
      ) : null}
    </VStack>
  );

  const simpleActions = (
    <VStack gap="$4">
      {header}
      <SimpleActions
        ready={data !== null}
        onPlay={playIn}
        onBookmark={() => setPanel(PANEL.RIBBONS)}
        onCopyAyah={copyAyah}
        onShareText={shareText}
        onShareImage={() => setSharing(true)}
        onMore={() => setMore(true)}
      />
    </VStack>
  );

  // A sub-view scrolls its own list, so it takes the frame, not the content.
  const body = () => {
    switch (panel) {
      case PANEL.ACTIONS:
        return <ActionsheetContent>{full ? actions : simpleActions}</ActionsheetContent>;
      case PANEL.RIBBONS:
        return (
          <ActionsheetContent>
            <VStack gap="$4">
              <VStack gap="$1">
                <BackLink onPress={backToActions} label={t("a11y.back")} name={title} />
                {heading(t("quran.bookmark.title"))}
              </VStack>
              {data ? (
                <BookmarkRibbons
                  target={target}
                  quranTheme={quranTheme}
                  storedPage={data.page}
                  onDone={onClose}
                />
              ) : null}
            </VStack>
          </ActionsheetContent>
        );
      case PANEL.REPEAT:
        return (
          <ActionsheetContent>
            <VStack gap="$4">
              <VStack gap="$1">
                <BackLink onPress={backToActions} label={t("a11y.back")} name={title} />
                {heading(t("quran.repeat.title"))}
              </VStack>
              {ayahsIn ? (
                <RepeatPanel
                  start={{ surah, ayah }}
                  ayahsIn={ayahsIn}
                  onStart={async (choice) => {
                    const started = await quranAudioPlayer.playRepeat(choice, ayahsIn);
                    if (started) onClose();
                    return started;
                  }}
                />
              ) : null}
            </VStack>
          </ActionsheetContent>
        );
      default:
        return (
          <ActionsheetFrame>
            <AyahSubView
              kind={panel}
              surah={surah}
              ayah={ayah}
              quranTheme={quranTheme}
              group={similar}
              tajweed={tajweed}
              onBack={backToActions}
              onGoTo={goTo}
              dragGesture={backDrag}
            />
          </ActionsheetFrame>
        );
    }
  };

  return (
    <>
      <Actionsheet
        isOpen
        onClose={onClose}
        snapPoints={SNAP_POINTS}
        dialogHalf={HALF_AWAY[side]}
        foldHalf={foldHalf}
        // A sub-view's header drag goes back, so the sheet takes none here.
        draggable={panel === PANEL.ACTIONS || panel === PANEL.RIBBONS || panel === PANEL.REPEAT}
        letsTouchesThroughWhileClosing>
        {body()}
      </Actionsheet>
      {sharing && data ? (
        <ShareImageSheet
          surah={surah}
          ayah={ayah}
          version={version}
          page={data.page}
          text={data.text}
          surahName={surahName}
          ayahRef={ayahRef}
          quranTheme={quranTheme}
          // The engine keeps no edition page images: Image makes the ayah card.
          imageAvailable={false}
          foldHalf={foldHalf}
          onClose={() => setSharing(false)}
        />
      ) : null}
    </>
  );
};

export default EngineAyahSheet;
