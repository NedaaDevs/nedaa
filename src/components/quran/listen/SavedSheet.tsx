import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Bookmark, BookmarkCheck } from "lucide-react-native";

import { ListenLibrary } from "@/components/quran/listen/ListenLibrary";
import { OfflineNote } from "@/components/quran/listen/OfflineNote";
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
import { Text } from "@/components/ui/text";
import { VStack } from "@/components/ui/vstack";
import {
  QURAN_LISTEN_TEST_ID,
  SAVED_SHEET_PAGE,
  type SavedSheetPage,
} from "@/constants/QuranListen";
import { useIsOffline } from "@/hooks/useIsOffline";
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

type Props = {
  isOpen: boolean;
  onClose: () => void;
  /** The page an opening starts on; Done on Add a surah closes an opening on it. */
  startOn?: SavedSheetPage;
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
          end={
            <Button
              intent="link"
              tone="accent"
              onPress={onDone}
              accessibilityLabel={t("quran.listen.saved.done")}>
              <Button.Text>{t("quran.listen.saved.done")}</Button.Text>
            </Button>
          }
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

type ListPageProps = {
  onAdd: (() => void) | null;
  onClose: () => void;
};

/** The saved and recent rows; mounted only while the sheet is open. */
const ListPage = ({ onAdd, onClose }: ListPageProps) => {
  const { t } = useTranslation();
  const offline = useIsOffline();

  return (
    <VStack testID={QURAN_LISTEN_TEST_ID.SAVED_SHEET} gap="$group">
      <Head
        title={t("quran.listen.saved.title")}
        end={<ActionsheetCloseButton onPress={onClose} />}
      />
      {offline ? <OfflineNote /> : null}
      <ListenLibrary onAdd={onAdd} onPlayed={onClose} />
    </VStack>
  );
};

/** Saved and recent, with the page that adds a surah to it. */
export const SavedSheet = ({
  isOpen,
  onClose,
  startOn = SAVED_SHEET_PAGE.LIST,
  recitationId,
}: Props) => {
  const [page, setPage] = useState<SavedSheetPage>(startOn);
  const [wasOpen, setWasOpen] = useState(false);

  if (isOpen !== wasOpen) {
    setWasOpen(isOpen);
    if (isOpen) setPage(startOn);
  }
  // Add a surah saves in the landing's voice; with none, the list shows.
  if (page === SAVED_SHEET_PAGE.ADD && !recitationId) setPage(SAVED_SHEET_PAGE.LIST);

  const addDone = startOn === SAVED_SHEET_PAGE.ADD ? onClose : () => setPage(SAVED_SHEET_PAGE.LIST);

  return (
    <Actionsheet isOpen={isOpen} onClose={onClose} snapPoints={[85]}>
      {/* Keyed by page, so each page opens at its top. */}
      <ActionsheetContent key={page}>
        {page === SAVED_SHEET_PAGE.ADD && recitationId ? (
          <AddPage recitationId={recitationId} onDone={addDone} />
        ) : (
          <ListPage
            onAdd={recitationId ? () => setPage(SAVED_SHEET_PAGE.ADD) : null}
            onClose={onClose}
          />
        )}
      </ActionsheetContent>
    </Actionsheet>
  );
};
