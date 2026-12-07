import { useEffect, useState } from "react";
import { Alert } from "react-native";
import { useTranslation } from "react-i18next";
import { Bookmark, BookmarkCheck } from "lucide-react-native";

import { OfflineNote } from "@/components/quran/listen/OfflineNote";
import { SavedRow } from "@/components/quran/listen/SavedRow";
import { SurahName } from "@/components/quran/listen/SurahName";
import {
  Actionsheet,
  ActionsheetCloseButton,
  ActionsheetContent,
  ActionsheetTitle,
} from "@/components/ui/actionsheet";
import { Button } from "@/components/ui/button";
import { HStack } from "@/components/ui/hstack";
import { Icon } from "@/components/ui/icon";
import { Pressable } from "@/components/ui/pressable";
import { Section } from "@/components/ui/section";
import { Skeleton } from "@/components/ui/skeleton";
import { Text } from "@/components/ui/text";
import { useThemeColor } from "@/components/ui/theme-color";
import { VStack } from "@/components/ui/vstack";
import {
  QURAN_LISTEN_SIZE,
  QURAN_LISTEN_TEST_ID,
  SAVED_SHEET_PAGE,
  type SavedSheetPage,
} from "@/constants/QuranListen";
import { SECTION_KIND } from "@/constants/Section";
import { useIsOffline } from "@/hooks/useIsOffline";
import { useListenLibrary, type LibraryRow } from "@/hooks/useListenLibrary";
import { readListenVoices, useListenVoices } from "@/services/quran-audio/listenVoices";
import { quranReciterRegistry } from "@/services/quran-audio/quranReciterRegistry";
import { isSaved, useListenSavedStore } from "@/stores/quranListenSaved";
import { recitationStyleKey } from "@/utils/quranListen";
import { ownEntry } from "@/utils/ownEntry";
import { localizedSurahName } from "@/utils/surahName";
import { SURAH_COUNT } from "@/utils/surahStep";

const SURAHS = Array.from({ length: SURAH_COUNT }, (_, index) => index + 1);
/** The bookmark on a surah in Add a surah. */
const TOGGLE_ICON = 22;
/** Rows the list shows while its voices are read. */
const LOADING_ROWS = 2;
/** A loading row's two lines, in points. */
const LOADING_LINE = { NAME: 14, PLACE: 10 } as const;

type Props = {
  isOpen: boolean;
  onClose: () => void;
  /** The voice Add a surah saves in: the one the landing plays. */
  recitationId: string | null;
};

/** The sheet's title row: a title, then Close or Done at the end edge. */
const Head = ({ title, end }: { title: string; end: React.ReactNode }) => (
  <HStack alignItems="center" justifyContent="space-between" gap="$stack">
    <ActionsheetTitle>
      <Text size="lg" bold typography="title" color="$fg">
        {title}
      </Text>
    </ActionsheetTitle>
    {end}
  </HStack>
);

/** A text button that keeps the 44 pt target. */
const TextButton = ({ label, onPress }: { label: string; onPress: () => void }) => (
  <Button intent="link" tone="accent" onPress={onPress} accessibilityLabel={label}>
    <Button.Text>{label}</Button.Text>
  </Button>
);

/** Every surah, each with a bookmark that saves it in the landing's voice. */
const AddPage = ({ recitationId, onDone }: { recitationId: string; onDone: () => void }) => {
  const { t, i18n } = useTranslation();
  const saved = useListenSavedStore((s) => s.saved);
  const toggle = useListenSavedStore((s) => s.toggle);
  const voice = useListenVoices((s) => ownEntry(s.voices, recitationId));

  useEffect(() => readListenVoices([recitationId]), [recitationId]);

  return (
    <VStack testID={QURAN_LISTEN_TEST_ID.SAVED_ADD} gap="$group">
      <VStack gap="$1">
        <Head
          title={t("quran.listen.saved.addTitle")}
          end={<TextButton label={t("quran.listen.saved.done")} onPress={onDone} />}
        />
        {voice ? (
          <Text size="sm" color="$muted" numberOfLines={1}>
            {t("quran.listen.downloads.voice", {
              name: quranReciterRegistry.localizedName(voice.reciter, i18n.language),
              style: t(recitationStyleKey(voice.recitation.style), voice.recitation.style),
            })}
          </Text>
        ) : null}
      </VStack>
      <VStack>
        {SURAHS.map((surah) => {
          const recording = { recitationId, surah };
          const checked = isSaved(saved, recording);
          const name = localizedSurahName(surah);
          const label = checked ? "a11y.quran.listen.unsaveSurah" : "a11y.quran.listen.saveSurah";
          return (
            // Only the bookmark acts: a tap on the name does not play.
            <HStack key={surah} alignItems="center" gap="$3" minHeight="$target">
              <VStack flex={1} minWidth={0}>
                <SurahName name={name} size="md" />
              </VStack>
              <Pressable
                onPress={() => toggle(recording)}
                accessibilityRole="button"
                // No checked state: iOS speaks it in English; the label says it.
                accessibilityLabel={t(label, { name })}
                width="$target"
                height="$target"
                alignItems="center"
                justifyContent="center"
                pressStyle={{ opacity: 0.6 }}>
                <Icon
                  as={checked ? BookmarkCheck : Bookmark}
                  size={TOGGLE_ICON}
                  color={checked ? "$accent" : "$muted"}
                />
              </Pressable>
            </HStack>
          );
        })}
      </VStack>
    </VStack>
  );
};

/** Saved rows held still while their voices are read. */
const LoadingRows = () => {
  const fill = useThemeColor("$track");
  return (
    <VStack testID={QURAN_LISTEN_TEST_ID.SAVED_LOADING} aria-hidden>
      {Array.from({ length: LOADING_ROWS }, (_, i) => (
        <HStack
          key={i}
          minHeight={QURAN_LISTEN_SIZE.SAVED_ROW_MIN_HEIGHT}
          alignItems="center"
          gap="$3">
          <Skeleton
            variant="circular"
            startColor={fill}
            style={{ width: QURAN_LISTEN_SIZE.SHEET_MARK, height: QURAN_LISTEN_SIZE.SHEET_MARK }}
          />
          <VStack flex={1} gap="$2">
            <Skeleton startColor={fill} style={{ width: "42%", height: LOADING_LINE.NAME }} />
            <Skeleton startColor={fill} style={{ width: "28%", height: LOADING_LINE.PLACE }} />
          </VStack>
        </HStack>
      ))}
    </VStack>
  );
};

type ListPageProps = {
  canAdd: boolean;
  onAdd: () => void;
  onClose: () => void;
};

/** The saved and recent rows; mounted only while the sheet is open. */
const ListPage = ({ canAdd, onAdd, onClose }: ListPageProps) => {
  const { t } = useTranslation();
  const offline = useIsOffline();
  const library = useListenLibrary();
  const removeSaved = useListenSavedStore((s) => s.remove);

  const play = (row: LibraryRow) => {
    row.play?.();
    onClose();
  };

  const remove = (row: LibraryRow) =>
    Alert.alert(localizedSurahName(row.surah), undefined, [
      { text: t("common.cancel"), style: "cancel" },
      {
        text: t("quran.listen.saved.remove"),
        style: "destructive",
        onPress: () => removeSaved(row),
      },
    ]);

  return (
    <VStack testID={QURAN_LISTEN_TEST_ID.SAVED_SHEET} gap="$group">
      <Head
        title={t("quran.listen.saved.title")}
        end={<ActionsheetCloseButton onPress={onClose} />}
      />
      {offline ? <OfflineNote /> : null}
      <Section
        title={t("quran.listen.saved.later")}
        kind={SECTION_KIND.LABEL}
        accessory={
          canAdd ? <TextButton label={t("quran.listen.saved.add")} onPress={onAdd} /> : null
        }>
        <VStack testID={QURAN_LISTEN_TEST_ID.SAVED_LATER}>
          {library.later.length > 0 ? (
            library.later.map((row) => (
              <SavedRow key={row.key} row={row} onPlay={play} onRemove={remove} />
            ))
          ) : library.loading ? (
            <LoadingRows />
          ) : (
            <VStack
              gap="$1"
              paddingVertical="$3"
              minHeight={QURAN_LISTEN_SIZE.SAVED_ROW_MIN_HEIGHT}>
              <Text size="md" fontWeight="600" color="$fg">
                {t("quran.listen.saved.empty.title")}
              </Text>
              <Text size="helper" color="$muted">
                {t("quran.listen.saved.empty.body")}
              </Text>
            </VStack>
          )}
        </VStack>
      </Section>
      {library.recent.length > 0 ? (
        <Section title={t("quran.listen.saved.recent")} kind={SECTION_KIND.LABEL}>
          <VStack testID={QURAN_LISTEN_TEST_ID.SAVED_RECENT}>
            {library.recent.map((row) => (
              <SavedRow key={row.key} row={row} onPlay={play} />
            ))}
          </VStack>
        </Section>
      ) : null}
    </VStack>
  );
};

/** The surahs saved for later and the last ten played; a tap plays one. */
export const SavedSheet = ({ isOpen, onClose, recitationId }: Props) => {
  const [page, setPage] = useState<SavedSheetPage>(SAVED_SHEET_PAGE.LIST);
  const [wasOpen, setWasOpen] = useState(false);

  // Each opening starts on the list.
  if (isOpen !== wasOpen) {
    setWasOpen(isOpen);
    if (isOpen) setPage(SAVED_SHEET_PAGE.LIST);
  }
  // Add a surah saves in the landing's voice; with none, the list shows.
  if (page === SAVED_SHEET_PAGE.ADD && !recitationId) setPage(SAVED_SHEET_PAGE.LIST);

  return (
    <Actionsheet isOpen={isOpen} onClose={onClose} snapPoints={[85]}>
      {/* Keyed by page, so each page opens at its top. */}
      <ActionsheetContent key={page}>
        {page === SAVED_SHEET_PAGE.ADD && recitationId ? (
          <AddPage recitationId={recitationId} onDone={() => setPage(SAVED_SHEET_PAGE.LIST)} />
        ) : (
          <ListPage
            canAdd={recitationId !== null}
            onAdd={() => setPage(SAVED_SHEET_PAGE.ADD)}
            onClose={onClose}
          />
        )}
      </ActionsheetContent>
    </Actionsheet>
  );
};
