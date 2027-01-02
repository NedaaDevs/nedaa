import type { ReactNode } from "react";
import { Alert } from "react-native";
import { useTranslation } from "react-i18next";

import { SavedRow } from "@/components/quran/listen/SavedRow";
import { Button } from "@/components/ui/button";
import { HStack } from "@/components/ui/hstack";
import { ListGroup } from "@/components/ui/list-group";
import { Section } from "@/components/ui/section";
import { Skeleton } from "@/components/ui/skeleton";
import { Text } from "@/components/ui/text";
import { useThemeColor } from "@/components/ui/theme-color";
import { VStack } from "@/components/ui/vstack";
import { QURAN_LISTEN_SIZE, QURAN_LISTEN_TEST_ID } from "@/constants/QuranListen";
import { SECTION_KIND } from "@/constants/Section";
import { useListenLibrary, type LibraryRow } from "@/hooks/useListenLibrary";
import { isSameRecording, type ListenRecording } from "@/stores/quranListenPlace";
import { useListenSavedStore } from "@/stores/quranListenSaved";
import { localizedSurahName } from "@/utils/surahName";

/** Rows the list shows while its voices are read. */
const LOADING_ROWS = 2;
/** A loading row's two lines, in points. */
const LOADING_LINE = { NAME: 14, PLACE: 10 } as const;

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

/** How to save a surah, where the saved ones will stand. */
const EmptyNote = () => {
  const { t } = useTranslation();
  return (
    <VStack gap="$1" paddingVertical="$3" minHeight={QURAN_LISTEN_SIZE.SAVED_ROW_MIN_HEIGHT}>
      <Text size="md" fontWeight="600" color="$fg">
        {t("quran.listen.saved.empty.title")}
      </Text>
      <Text size="helper" color="$muted">
        {t("quran.listen.saved.empty.body")}
      </Text>
    </VStack>
  );
};

type Props = {
  /** Opens Add a surah; null while no voice is there to save in. */
  onAdd: (() => void) | null;
  /** Runs after a row plays. */
  onPlayed?: () => void;
  /** The surah already shown above the library; Recently played leaves it out. */
  above?: ListenRecording | null;
  /** Groups the rows on cards, for a library that stands on the sky. */
  cards?: boolean;
};

/** The surahs saved for later and the last ten played; a tap plays one. */
export const ListenLibrary = ({ onAdd, onPlayed, above = null, cards = false }: Props) => {
  const { t } = useTranslation();
  const library = useListenLibrary();
  const removeSaved = useListenSavedStore((s) => s.remove);
  const recent = library.recent.filter((row) => !above || !isSameRecording(row, above));

  const play = (row: LibraryRow) => {
    row.play?.();
    onPlayed?.();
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

  const rows = (list: LibraryRow[], onRemove?: (row: LibraryRow) => void) =>
    list.map((row) => (
      <SavedRow key={row.key} row={row} onPlay={play} onRemove={onRemove} inCard={cards} />
    ));
  const group = (testID: string, children: ReactNode) =>
    cards ? (
      <ListGroup testID={testID}>{children}</ListGroup>
    ) : (
      <VStack testID={testID}>{children}</VStack>
    );
  const note = library.loading ? <LoadingRows /> : <EmptyNote />;

  return (
    <VStack gap="$group">
      <Section
        title={t("quran.listen.saved.later")}
        kind={SECTION_KIND.LABEL}
        accessory={
          onAdd ? (
            <Button
              intent="link"
              tone="accent"
              onPress={onAdd}
              accessibilityLabel={t("quran.listen.saved.add")}>
              <Button.Text>{t("quran.listen.saved.add")}</Button.Text>
            </Button>
          ) : null
        }>
        {group(
          QURAN_LISTEN_TEST_ID.SAVED_LATER,
          library.later.length > 0 ? (
            rows(library.later, remove)
          ) : (
            <VStack paddingHorizontal={cards ? "$3.5" : undefined}>{note}</VStack>
          )
        )}
      </Section>
      {recent.length > 0 ? (
        <Section title={t("quran.listen.saved.recent")} kind={SECTION_KIND.LABEL}>
          {group(QURAN_LISTEN_TEST_ID.SAVED_RECENT, rows(recent))}
        </Section>
      ) : null}
    </VStack>
  );
};
