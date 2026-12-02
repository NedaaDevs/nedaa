import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Check } from "lucide-react-native";
import { keyboardFilter } from "miftah";

import { OfflineNote } from "@/components/quran/listen/OfflineNote";
import { ReciterMark } from "@/components/quran/listen/ReciterMark";
import {
  Actionsheet,
  ActionsheetCloseButton,
  ActionsheetContent,
  ActionsheetTitle,
} from "@/components/ui/actionsheet";
import { Box } from "@/components/ui/box";
import { HStack } from "@/components/ui/hstack";
import { Icon } from "@/components/ui/icon";
import { SpokenStatus } from "@/components/ui/live-region";
import { Pressable } from "@/components/ui/pressable";
import { SearchField } from "@/components/ui/search-field";
import { Section } from "@/components/ui/section";
import { StatePanel } from "@/components/ui/state-panel";
import { Text } from "@/components/ui/text";
import { VStack } from "@/components/ui/vstack";
import {
  QURAN_LISTEN_SIZE,
  QURAN_LISTEN_TEST_ID,
  RECITER_PICK_CLOSE_MS,
} from "@/constants/QuranListen";
import { SECTION_KIND } from "@/constants/Section";
import { STATE_PANEL_VARIANT } from "@/constants/StatePanel";
import { useIsOffline } from "@/hooks/useIsOffline";
import { quranAudioDownload } from "@/services/quran-audio/quranAudioDownload";
import { quranReciterRegistry } from "@/services/quran-audio/quranReciterRegistry";
import { useQuranAudioStore } from "@/stores/quranAudio";
import type { QuranRecitation, QuranReciter } from "@/types/quran-audio";
import { isMurattal, recitationStyleKey } from "@/utils/quranListen";
import { localizedSurahName } from "@/utils/surahName";
import { foldArabic } from "@/utils/tashkeel";

/** The check on a chosen style chip or reciter. */
const CHECK = 16;

/** What the sheet read when it opened. */
type Catalog = {
  reciters: QuranReciter[];
  /** The recitation that plays now, after the player's fallback. */
  currentId: string | null;
  /** Saved surahs per recitation id. */
  saved: Map<string, number>;
};

/** A reciter as one row draws it. */
type Option = {
  reciter: QuranReciter;
  name: string;
  /** Surahs saved across the reciter's styles. */
  saved: number;
};

const savedCount = (rec: QuranRecitation) =>
  quranAudioDownload.downloadedSurahs(rec.id, rec.fileFormat).length;

type StyleChipProps = {
  label: string;
  spoken: string;
  checked: boolean;
  disabled: boolean;
  onPress: () => void;
};

/** One style of a reciter who records in more than one. */
const StyleChip = ({ label, spoken, checked, disabled, onPress }: StyleChipProps) => (
  <Pressable
    testID={QURAN_LISTEN_TEST_ID.STYLE_CHIP}
    onPress={onPress}
    disabled={disabled}
    flexDirection="row"
    alignItems="center"
    gap="$1.5"
    minHeight="$target"
    paddingHorizontal="$3.5"
    borderRadius="$chip"
    borderWidth={QURAN_LISTEN_SIZE.CONTROL_BORDER}
    borderColor={checked ? "$fg" : "$handle"}
    backgroundColor={checked ? "$fg" : "transparent"}
    pressStyle={{ opacity: 0.8 }}
    accessibilityRole="radio"
    accessibilityLabel={spoken}
    accessibilityState={{ checked, disabled }}>
    {checked ? <Icon as={Check} size={CHECK} color="$bg" /> : null}
    <Text size="md" fontWeight="600" color={checked ? "$bg" : "$fg"}>
      {label}
    </Text>
  </Pressable>
);

type RowProps = {
  option: Option;
  checkedId: string | null;
  saved: Map<string, number>;
  offline: boolean;
  onPick: (recitationId: string) => void;
};

/** A reciter: one radio, or a radio per style when there is more than one. */
const ReciterOption = ({ option, checkedId, saved, offline, onPick }: RowProps) => {
  const { t } = useTranslation();
  const { reciter, name } = option;
  const recs = reciter.recitations;
  const styleOf = (rec: QuranRecitation) => t(recitationStyleKey(rec.style), rec.style);
  // Offline, only a style with saved surahs can play.
  const blocked = (rec: QuranRecitation) => offline && (saved.get(rec.id) ?? 0) === 0;
  const off = recs.every(blocked);
  const current = recs.some((rec) => rec.id === checkedId);
  const single = recs.length === 1;
  const murattalOnly = recs.every((rec) => isMurattal(rec.style));

  const count =
    option.saved > 0 ? t("quran.listen.reciterSheet.onDevice", { count: option.saved }) : null;
  // The style is said in every case; it shows only when it tells reciters apart.
  const shownStyle = single && !murattalOnly ? styleOf(recs[0]) : null;
  const meta = off
    ? t("quran.listen.reciterSheet.needsConnection")
    : [shownStyle, count].filter(Boolean).join(" · ") || null;
  // Ayah times come only with a recording that has them.
  const timed = recs.filter((rec) => rec.timings);
  const follow =
    off || timed.length === 0
      ? null
      : timed.length < recs.length
        ? t("quran.listen.reciterSheet.followStyle", { style: styleOf(timed[0]) })
        : t("quran.listen.reciterSheet.follow");

  const head = (
    <HStack alignItems="center" gap="$3" minHeight="$target">
      <ReciterMark name={name} size={QURAN_LISTEN_SIZE.SHEET_MARK} />
      <VStack flex={1} minWidth={0}>
        <Text
          size="lg"
          fontWeight={current ? "700" : "600"}
          color={off ? "$muted" : "$fg"}
          numberOfLines={1}>
          {name}
        </Text>
        {meta ? (
          <Text size="helper" color="$muted">
            {meta}
          </Text>
        ) : null}
        {follow ? (
          <Text size="helper" color="$muted">
            {follow}
          </Text>
        ) : null}
        {/* Unpublished reciters show only in dev and debug builds, for testing. */}
        {recs.some((rec) => !rec.published) ? (
          <Text size="helper" fontWeight="600" color="$warning">
            Unpublished
          </Text>
        ) : null}
      </VStack>
      {single && current ? <Icon as={Check} size={CHECK} color="$accent" /> : null}
    </HStack>
  );

  if (single) {
    const rec = recs[0];
    const spoken = [name, off ? meta : styleOf(rec), off ? null : count, follow]
      .filter((part): part is string => Boolean(part))
      .reduce((first, second) => t("a11y.join", { first, second }));
    return (
      <Pressable
        testID={QURAN_LISTEN_TEST_ID.RECITER_OPTION}
        onPress={() => onPick(rec.id)}
        disabled={off}
        paddingVertical="$3"
        pressStyle={{ opacity: 0.8 }}
        accessibilityRole="radio"
        accessibilityLabel={spoken}
        accessibilityState={{ checked: current, disabled: off }}>
        {head}
      </Pressable>
    );
  }

  return (
    <VStack testID={QURAN_LISTEN_TEST_ID.RECITER_OPTION} gap="$2" paddingVertical="$3">
      {head}
      <HStack
        flexWrap="wrap"
        gap="$2"
        accessibilityRole="radiogroup"
        accessibilityLabel={t("a11y.quran.listen.reciterStyles", { name })}>
        {recs.map((rec) => {
          const style = styleOf(rec);
          return (
            <StyleChip
              key={rec.id}
              label={style}
              spoken={
                rec.timings
                  ? t("a11y.join", { first: style, second: t("quran.listen.reciterSheet.follow") })
                  : style
              }
              checked={rec.id === checkedId}
              disabled={blocked(rec)}
              onPress={() => onPick(rec.id)}
            />
          );
        })}
      </HStack>
    </VStack>
  );
};

type Props = {
  isOpen: boolean;
  onClose: () => void;
  /** The surah a first visit asked for, which plays once a reciter is chosen. */
  contextSurah?: number | null;
  /** Called after the pick is saved, as the sheet closes. */
  onPicked?: (recitationId: string) => void;
};

type Shown = { chosen: boolean; recitationId: string | null };

const readShown = (): Shown => {
  const { listenReciterChosen, listenRecitationId } = useQuranAudioStore.getState();
  return { chosen: listenReciterChosen, recitationId: listenRecitationId };
};

/** The Listen reciters, the current one first; a pick is kept for next time. */
export const ReciterSheet = ({ isOpen, onClose, contextSurah = null, onPicked }: Props) => {
  const { t, i18n } = useTranslation();
  const offline = useIsOffline();
  const setListenRecitation = useQuranAudioStore((s) => s.setListenRecitation);

  // undefined while read, null when the read failed.
  const [catalog, setCatalog] = useState<Catalog | null | undefined>(undefined);
  const [attempt, setAttempt] = useState(0);
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState<string | null>(null);
  const [footerHeight, setFooterHeight] = useState(0);
  // The store as the sheet opened: a pick moves the check, not the sections.
  const [shown, setShown] = useState(readShown);
  const [wasOpen, setWasOpen] = useState(false);
  const closing = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pending = useRef<string | null>(null);

  if (isOpen !== wasOpen) {
    setWasOpen(isOpen);
    if (isOpen) {
      setShown(readShown());
      setCatalog(undefined);
      setQuery("");
      setPicked(null);
    }
  }

  useEffect(() => {
    if (!isOpen) return;
    let alive = true;
    Promise.all([
      quranReciterRegistry.listenReciters(),
      quranReciterRegistry.resolveListenRecitation(
        useQuranAudioStore.getState().listenRecitationId
      ),
    ])
      .then(([reciters, current]) => {
        if (!alive) return;
        const saved = new Map(
          reciters.flatMap((r) => r.recitations.map((rec) => [rec.id, savedCount(rec)] as const))
        );
        setCatalog({ reciters, currentId: current?.id ?? null, saved });
      })
      .catch(() => {
        if (alive) setCatalog(null);
      });
    return () => {
      alive = false;
    };
  }, [isOpen, attempt]);

  useEffect(
    () => () => {
      if (closing.current) clearTimeout(closing.current);
    },
    []
  );

  // Every way out passes here, so a pick still plays its surah when the
  // sheet is closed by hand before the timer.
  const close = () => {
    if (closing.current) clearTimeout(closing.current);
    closing.current = null;
    const pickedId = pending.current;
    pending.current = null;
    onClose();
    if (pickedId !== null) onPicked?.(pickedId);
  };

  const pick = (recitationId: string) => {
    if (closing.current) return;
    setPicked(recitationId);
    setListenRecitation(recitationId);
    pending.current = recitationId;
    // The check moves first; the sheet closes once it has been seen.
    closing.current = setTimeout(close, RECITER_PICK_CLOSE_MS);
  };

  // A first visit has no current reciter, only the default it would fall back to.
  const currentId = shown.chosen ? (catalog?.currentId ?? null) : null;
  const checkedId = picked ?? currentId;
  const saved = catalog?.saved ?? new Map<string, number>();
  const options: Option[] = (catalog?.reciters ?? [])
    .map((reciter) => ({
      reciter,
      name: quranReciterRegistry.localizedName(reciter, i18n.language),
      saved: reciter.recitations.reduce((sum, rec) => sum + (saved.get(rec.id) ?? 0), 0),
    }))
    .sort((a, b) => a.name.localeCompare(b.name, i18n.language));
  const current = options.find((o) => o.reciter.recitations.some((rec) => rec.id === currentId));

  // Folded on both sides, so احمد finds أحمد and tashkeel never blocks a match.
  const q = foldArabic(query.trim());
  const results = q
    ? options.filter(
        (o) =>
          keyboardFilter(foldArabic(o.reciter.nameArabic), q) ||
          keyboardFilter(o.reciter.nameEnglish, q)
      )
    : null;

  const row = (option: Option) => (
    <ReciterOption
      key={option.reciter.id}
      option={option}
      checkedId={checkedId}
      saved={saved}
      offline={offline}
      onPick={pick}
    />
  );

  const body = () => {
    if (catalog === null) {
      return (
        <StatePanel
          variant={STATE_PANEL_VARIANT.FLAT}
          title={t("quran.listen.reciterSheet.loadFailed")}
          body={t("quran.listen.loadFailed.body")}
          action={{ label: t("common.retry"), onPress: () => setAttempt((n) => n + 1) }}
        />
      );
    }
    if (catalog === undefined) {
      return (
        <Text
          size="label"
          color="$muted"
          textAlign="center"
          paddingVertical="$section"
          accessibilityState={{ busy: true }}>
          {t("quran.listen.loading")}
        </Text>
      );
    }
    if (results) {
      return results.length === 0 ? (
        <StatePanel
          variant={STATE_PANEL_VARIANT.FLAT}
          title={t("quran.listen.reciterSheet.noMatch.title")}
          body={t("quran.listen.reciterSheet.noMatch.body")}
        />
      ) : (
        <Section
          title={t("quran.listen.reciterSheet.found", { count: results.length })}
          kind={SECTION_KIND.LABEL}>
          <VStack>{results.map(row)}</VStack>
        </Section>
      );
    }
    return (
      <VStack gap="$group">
        {current ? (
          <Section title={t("quran.listen.reciterSheet.current")} kind={SECTION_KIND.LABEL}>
            {row(current)}
          </Section>
        ) : null}
        <Section title={t("quran.listen.reciterSheet.all")} kind={SECTION_KIND.LABEL}>
          <VStack>{options.filter((o) => o !== current).map(row)}</VStack>
        </Section>
      </VStack>
    );
  };

  // Said as a search lands; no match says itself through its panel.
  const found =
    results && results.length > 0
      ? t("quran.listen.reciterSheet.found", { count: results.length })
      : null;

  const footer =
    current && current.saved > 0 ? (
      <Box
        backgroundColor="$raised"
        paddingHorizontal="$screen"
        paddingTop="$3"
        paddingBottom="$section"
        onLayout={(e) => setFooterHeight(e.nativeEvent.layout.height)}>
        <Text size="helper" color="$muted">
          {t("quran.listen.reciterSheet.foot")}
        </Text>
      </Box>
    ) : undefined;

  return (
    <Actionsheet isOpen={isOpen} onClose={close} snapPoints={[85]} footer={footer}>
      <ActionsheetContent>
        <VStack
          testID={QURAN_LISTEN_TEST_ID.RECITER_SHEET}
          gap="$group"
          paddingBottom={footer ? footerHeight : 0}>
          <HStack alignItems="center" justifyContent="space-between" gap="$stack">
            <ActionsheetTitle>
              <Text size="lg" bold typography="title" color="$fg">
                {t("quran.listen.reciterSheet.title")}
              </Text>
            </ActionsheetTitle>
            <ActionsheetCloseButton onPress={close} />
          </HStack>
          {contextSurah !== null ? (
            <Text size="md" color="$muted" textAlign="center">
              {t("quran.listen.reciterSheet.context", { name: localizedSurahName(contextSurah) })}
            </Text>
          ) : null}
          {offline ? <OfflineNote /> : null}
          <SearchField
            value={query}
            onChangeText={setQuery}
            placeholder={t("quran.listen.reciterSheet.searchPlaceholder")}
            accessibilityLabel={t("a11y.quran.listen.searchReciters")}
          />
          {body()}
          <SpokenStatus message={found} />
        </VStack>
      </ActionsheetContent>
    </Actionsheet>
  );
};
