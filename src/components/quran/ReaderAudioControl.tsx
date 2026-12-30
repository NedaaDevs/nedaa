import { useCallback, useEffect, useState } from "react";
import { Pressable, View } from "react-native";
import { getTokenValue, XStack, YStack } from "tamagui";
import { MotiView } from "moti";
import {
  Play,
  Pause,
  X,
  Highlighter,
  ChevronDown,
  Download,
  CheckCircle2,
  LocateFixed,
} from "lucide-react-native";
import { useTranslation } from "react-i18next";

import { Text } from "@/components/ui/text";
import { Spinner } from "@/components/ui/spinner";
import { DownloadStatus, type MushafVersion, QuranThemeType } from "@/enums/quran";
import { QURAN_THEME_COLORS } from "@/constants/Quran";
import { useQuranStore } from "@/stores/quran";
import { useQuranAudioStore } from "@/stores/quranAudio";
import { QURAN_PLAYER_STATE, isReaderQueue } from "@/types/quran-audio";
import { quranAudioPlayer } from "@/services/quran-audio/quranAudioPlayer";
import { quranReciterRegistry } from "@/services/quran-audio/quranReciterRegistry";
import { quranAudioDownload } from "@/services/quran-audio/quranAudioDownload";
import { QuranManifestService } from "@/services/quran-manifest";
import { QuranContentDB } from "@/services/quran-content-db";
import { usePreferencesStore } from "@/stores/preferences";
import { useRTL } from "@/contexts/RTLContext";
import { ReaderReciterSheet } from "@/components/quran/ReaderReciterSheet";
import { touchBox, touchGrowth } from "@/components/ui/pressable/touchPad";

// The drawn size of each control in the row, at each scale.
const ROW_SIZES = {
  regular: { icon: "$9", follow: "$9.5", play: "$10" },
  larger: { icon: "$11", follow: "$11", play: "$13.5" },
} as const;

type RowPoints = Record<keyof (typeof ROW_SIZES)["regular"], number>;

// The row's sizes in points, for the box arithmetic.
const rowPoints = (scale: keyof typeof ROW_SIZES): RowPoints => {
  const { icon, follow, play } = ROW_SIZES[scale];
  const at = (token: typeof icon | typeof follow | typeof play): number =>
    getTokenValue(token, "size");
  return { icon: at(icon), follow: at(follow), play: at(play) };
};

type PageAyah = { surahNumber: number; ayahNumber: number };

// The first ayah on a page. An edition that is not installed has no glyph
// bounds to read, so the Quran text gives it.
const firstAyahOn = async (
  page: number,
  version: MushafVersion,
  installed: boolean
): Promise<PageAyah | undefined> => {
  if (!installed) return (await QuranContentDB.getAyahsForPage(page))[0];
  const glyphs = await QuranContentDB.getGlyphBounds(version, page);
  return glyphs.find((glyph) => !glyph.isMarker);
};

// How far the row's frame reaches past its controls: the smallest one's box
// sideways, the tallest one's up and down.
const rowGrowth = (sizes: RowPoints) => {
  const drawn = Object.values(sizes);
  return { x: touchGrowth(Math.min(...drawn)), y: touchGrowth(Math.max(...drawn)) };
};

// The card's top padding and its gap above the row, at each scale: room for
// the reciter's 44 pt box.
const CARD_SPACE = {
  regular: { top: "$2.5", gap: "$2" },
  larger: { top: "$2", gap: "$1.5" },
} as const;

// The reciter's button is drawn this tall.
export const RECITER_HEIGHT = 30;

// The reciter's box grows toward the floor into the card's top padding and
// the gap the row's frame leaves; iOS drops a touch outside the card.
const reciterReach = (space: (typeof CARD_SPACE)[keyof typeof CARD_SPACE], rowUp: number) => {
  const need = getTokenValue("$target", "size") - RECITER_HEIGHT;
  const up = Math.min(getTokenValue(space.top, "space"), need);
  const below = Math.max(0, getTokenValue(space.gap, "space") - rowUp);
  return { up, down: Math.min(below, need - up) };
};

// A negative margin that gives back `n` points of layout.
const giveBack = (n: number) => (n === 0 ? 0 : -n);

const CARD_SHADOW = {
  shadowColor: "#000",
  shadowOffset: { width: 0, height: 2 },
  shadowOpacity: 0.18,
  shadowRadius: 8,
  elevation: 5,
} as const;

// Floating reader audio control for the current recitation — its own control (not
// the Listen mini-player), pinned where the auto-scroll control sits and following
// the reader chrome (`visible`). Two-row card: reciter (tap to switch) on top;
// download, read-along toggle, play/pause, stop beneath. The "Larger controls"
// preference scales the same layout up.
const ReaderAudioControl = ({
  quranTheme,
  visible,
  onLocate,
}: {
  quranTheme: QuranThemeType;
  visible: boolean;
  // Jump the reader back to the recited ayah (sync after scrolling away).
  onLocate?: () => void;
}) => {
  const { t, i18n } = useTranslation();
  const { isRTL } = useRTL();
  const colors = QURAN_THEME_COLORS[quranTheme];
  const big = usePreferencesStore((s) => s.largeControls);
  const sizes = rowPoints(big ? "larger" : "regular");
  const growth = rowGrowth(sizes);
  const space = CARD_SPACE[big ? "larger" : "regular"];
  const reach = reciterReach(space, growth.y);

  const readAlong = useQuranStore((s) => s.readAlong);
  const toggleReadAlong = useQuranStore((s) => s.toggleReadAlong);
  const currentPage = useQuranStore((s) => s.currentPage);
  const version = useQuranStore((s) => s.currentVersion);
  const installed = useQuranStore(
    (s) => s.versionDownloads[s.currentVersion]?.status === DownloadStatus.COMPLETE
  );
  const playerState = useQuranAudioStore((s) => s.playerState);
  const queueKind = useQuranAudioStore((s) => s.queue?.kind);
  const readerRecitationId = useQuranAudioStore((s) => s.readerRecitationId);

  const [reciterName, setReciterName] = useState<string | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);

  useEffect(() => {
    let alive = true;
    quranReciterRegistry.reciterOf(readerRecitationId).then((r) => {
      if (alive && r) setReciterName(quranReciterRegistry.localizedName(r, i18n.language));
    });
    return () => {
      alive = false;
    };
  }, [readerRecitationId, i18n.language]);

  // Offline the current page's surah (per-ayah files). Streaming per-ayah is
  // unreliable, so the reader lets you pull a surah's bundle for local playback.
  const [dl, setDl] = useState<"idle" | "busy" | "done">("idle");

  const findFirstAyah = useCallback(
    () => firstAyahOn(currentPage, version, installed),
    [currentPage, version, installed]
  );

  const resolveTarget = useCallback(
    async (surah: number) => {
      const [recitation, surahMeta, manifest] = await Promise.all([
        quranReciterRegistry.getRecitationById(readerRecitationId),
        QuranContentDB.getSurah(surah),
        QuranManifestService.fetchManifest(),
      ]);
      if (!recitation || !surahMeta || !manifest) return null;
      return { recitation, surah, ayahCount: surahMeta.ayahCount, baseUrl: manifest.baseUrl };
    },
    [readerRecitationId]
  );

  // Reflect whether the current page's surah is already saved.
  useEffect(() => {
    let alive = true;
    const reflect = async () => {
      const first = await findFirstAyah();
      if (!alive) return;
      const tgt = first ? await resolveTarget(first.surahNumber) : null;
      if (!alive) return;
      if (!tgt) {
        setDl("idle");
        return;
      }
      const has = await quranAudioDownload.hasSurah(
        tgt.recitation.id,
        tgt.surah,
        tgt.ayahCount,
        tgt.recitation.fileFormat
      );
      if (alive) setDl(has ? "done" : "idle");
    };
    void reflect();
    return () => {
      alive = false;
    };
  }, [findFirstAyah, resolveTarget]);

  const onDownload = async () => {
    if (dl !== "idle") return;
    const first = await findFirstAyah();
    const tgt = first ? await resolveTarget(first.surahNumber) : null;
    if (!tgt) return;
    setDl("busy");
    await quranAudioDownload.downloadSurah(tgt.recitation, tgt.surah, tgt.ayahCount, tgt.baseUrl);
    const has = await quranAudioDownload.hasSurah(
      tgt.recitation.id,
      tgt.surah,
      tgt.ayahCount,
      tgt.recitation.fileFormat
    );
    setDl(has ? "done" : "idle");
  };

  // Only reflect the reader's own (ayah) playback — a Listen (surah) session sharing
  // the player must not surface in the reader control.
  const isReaderPlayback = isReaderQueue(queueKind);
  const loading = isReaderPlayback && playerState === QURAN_PLAYER_STATE.LOADING;
  const playing = isReaderPlayback && playerState === QURAN_PLAYER_STATE.PLAYING;
  const active = isReaderPlayback && playerState !== QURAN_PLAYER_STATE.IDLE;

  const onPlayPause = async () => {
    if (playing) {
      void quranAudioPlayer.pause();
      return;
    }
    if (isReaderPlayback && playerState === QURAN_PLAYER_STATE.PAUSED) {
      void quranAudioPlayer.resume();
      return;
    }
    // Idle → start from the first ayah on the current page (the ayah action sheet
    // is the way to start from a specific ayah).
    const first = await findFirstAyah();
    if (first) void quranAudioPlayer.playFromHere(first.surahNumber, first.ayahNumber);
  };

  const reciterButton = (fontSize: number, chevron: number) => (
    <Pressable
      onPress={() => setSheetOpen(true)}
      accessibilityRole="button"
      accessibilityLabel={t("quran.reader.chooseReciter")}
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 3,
        minHeight: RECITER_HEIGHT + reach.up + reach.down,
        // Padding keeps the text and chevron centred in the 30 pt it draws.
        paddingTop: reach.up,
        paddingBottom: reach.down,
        marginTop: giveBack(reach.up),
        marginBottom: giveBack(reach.down),
      }}>
      <Text
        fontSize={fontSize}
        fontWeight="700"
        color={colors.headerColor}
        numberOfLines={1}
        maxWidth={240}>
        {reciterName ?? t("quran.reader.reciter")}
      </Text>
      <ChevronDown size={chevron} color={colors.headerColor} opacity={0.8} />
    </Pressable>
  );

  // Read-along on = the pen itself lights up in the theme accent (no filled dot).
  const followToggle = (touch: number, icon: number) => (
    <Pressable
      onPress={toggleReadAlong}
      accessibilityRole="switch"
      accessibilityState={{ checked: readAlong }}
      accessibilityLabel={t("a11y.quran.readAlong")}
      style={touchBox(touch)}>
      <Highlighter
        size={icon}
        color={readAlong ? colors.markerColor : colors.headerColor}
        opacity={readAlong ? 1 : 0.5}
      />
    </Pressable>
  );

  const playButton = (size: number, icon: number) => (
    <Pressable
      onPress={onPlayPause}
      disabled={loading}
      accessibilityRole="button"
      accessibilityLabel={t(playing ? "a11y.quran.listen.pause" : "a11y.quran.listen.play")}
      style={touchBox(size)}>
      <YStack
        width={size}
        height={size}
        borderRadius="$pill"
        alignItems="center"
        justifyContent="center"
        backgroundColor={colors.headerColor}>
        {loading ? (
          <Spinner size="small" color={colors.background} />
        ) : playing ? (
          <Pause size={icon} color={colors.background} fill={colors.background} />
        ) : (
          // The play triangle points along the reading direction. Mirroring
          // lives on a wrapper View: transforms on the Svg break its rendering.
          <View style={isRTL ? { transform: [{ scaleX: -1 }] } : undefined}>
            <Play size={icon} color={colors.background} fill={colors.background} />
          </View>
        )}
      </YStack>
    </Pressable>
  );

  const downloadButton = (touch: number, icon: number) => (
    <Pressable
      onPress={onDownload}
      disabled={dl !== "idle"}
      accessibilityRole="button"
      accessibilityLabel={t("quran.reader.downloadSurah")}
      style={touchBox(touch)}>
      {dl === "busy" ? (
        <Spinner size="small" color={colors.headerColor} />
      ) : dl === "done" ? (
        <CheckCircle2 size={icon} color={colors.headerColor} opacity={0.7} />
      ) : (
        <Download size={icon} color={colors.headerColor} opacity={0.7} />
      )}
    </Pressable>
  );

  // Sync: jump back to the recited ayah. Only meaningful mid-playback.
  const locateButton = (touch: number, icon: number) =>
    active && onLocate ? (
      <Pressable
        onPress={onLocate}
        accessibilityRole="button"
        accessibilityLabel={t("a11y.quran.listen.goToPlaying")}
        style={touchBox(touch)}>
        <LocateFixed size={icon} color={colors.headerColor} opacity={0.7} />
      </Pressable>
    ) : null;

  const stopButton = (touch: number, icon: number) =>
    active ? (
      <Pressable
        onPress={() => void quranAudioPlayer.stop()}
        accessibilityRole="button"
        accessibilityLabel={t("common.stop")}
        style={touchBox(touch)}>
        <X size={icon} color={colors.headerColor} opacity={0.7} />
      </Pressable>
    ) : (
      <YStack width={touch} height={touch} />
    );

  return (
    <>
      <MotiView
        animate={{ opacity: visible ? 1 : 0, translateY: visible ? 0 : 8 }}
        transition={{ type: "timing", duration: 180 }}
        pointerEvents={visible ? "auto" : "none"}>
        {/* Reciter name on its own row (long names fit), controls beneath. The
        "Larger controls" preference only scales the same layout up. */}
        <YStack
          gap={space.gap}
          paddingHorizontal={big ? "$4" : "$3"}
          paddingTop={space.top}
          paddingBottom={big ? "$2.5" : "$1.5"}
          borderRadius={big ? 24 : 22}
          minWidth={big ? 300 : undefined}
          backgroundColor={`${colors.background}F5`}
          borderWidth={1}
          borderColor={colors.frameColor}
          style={CARD_SHADOW}>
          {/* The frame holds the reciter's grown box; its margins keep the
          card's layout. */}
          <YStack
            alignSelf="center"
            paddingTop={reach.up}
            marginTop={giveBack(reach.up)}
            paddingBottom={reach.down}
            marginBottom={giveBack(reach.down)}>
            {reciterButton(big ? 15 : 14, big ? 16 : 14)}
          </YStack>
          {/* iOS takes a touch only inside the row's frame: it grows by the
          boxes' growth, and its margins keep the card's layout. */}
          <XStack
            alignItems="center"
            justifyContent="center"
            gap={big ? "$4" : "$2"}
            paddingHorizontal={growth.x}
            marginHorizontal={-growth.x}
            paddingVertical={growth.y}
            marginVertical={-growth.y}>
            {downloadButton(sizes.icon, big ? 22 : 18)}
            {followToggle(sizes.follow, big ? 20 : 18)}
            {playButton(sizes.play, big ? 24 : 20)}
            {locateButton(sizes.icon, big ? 22 : 18)}
            {stopButton(sizes.icon, big ? 22 : 18)}
          </XStack>
        </YStack>
      </MotiView>

      <ReaderReciterSheet isOpen={sheetOpen} onClose={() => setSheetOpen(false)} />
    </>
  );
};

export default ReaderAudioControl;
