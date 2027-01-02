import { useTranslation } from "react-i18next";
import { Play } from "lucide-react-native";

import { PlaceLine } from "@/components/quran/listen/PlaceLine";
import { ReciterMark } from "@/components/quran/listen/ReciterMark";
import { SurahMedallion } from "@/components/quran/listen/SurahMedallion";
import { SurahName } from "@/components/quran/listen/SurahName";
import { Icon } from "@/components/ui/icon";
import { Pressable } from "@/components/ui/pressable";
import { Text } from "@/components/ui/text";
import { VStack } from "@/components/ui/vstack";
import { QURAN_LISTEN_ROW_ACTION, QURAN_LISTEN_SIZE } from "@/constants/QuranListen";
import { LIBRARY_HOLD_KEY, type LibraryRow } from "@/hooks/useListenLibrary";
import { localizedSurahName } from "@/utils/surahName";

/** A held row is drawn at this ink. */
const HELD_OPACITY = 0.5;

type Props = {
  row: LibraryRow;
  onPlay: (row: LibraryRow) => void;
  /** Takes the row off the saved list; a recent row has none. */
  onRemove?: (row: LibraryRow) => void;
  /** Insets the row to its card's edges, leads with the surah's number and marks that it plays. */
  inCard?: boolean;
};

/** A surah in a voice: a tap plays it from its place; a saved one can leave. */
export const SavedRow = ({ row, onPlay, onRemove, inCard = false }: Props) => {
  const { t } = useTranslation();
  const remove = t("quran.listen.saved.remove");
  const held = row.play === null;

  return (
    // A held row ignores a press but keeps its remove path.
    <Pressable
      onPress={held ? undefined : () => onPlay(row)}
      onLongPress={onRemove ? () => onRemove(row) : undefined}
      accessibilityRole="button"
      accessibilityLabel={row.spoken}
      // No disabled state: iOS speaks it in English; the label says why it waits.
      accessibilityHint={held ? undefined : t("a11y.quran.listen.playSurah")}
      accessibilityActions={
        onRemove ? [{ name: QURAN_LISTEN_ROW_ACTION.REMOVE, label: remove }] : undefined
      }
      onAccessibilityAction={(event) => {
        if (event.nativeEvent.actionName === QURAN_LISTEN_ROW_ACTION.REMOVE) onRemove?.(row);
      }}
      minHeight={QURAN_LISTEN_SIZE.SAVED_ROW_MIN_HEIGHT}
      flexDirection="row"
      alignItems="center"
      gap="$3"
      paddingHorizontal={inCard ? "$3.5" : undefined}
      opacity={held ? HELD_OPACITY : 1}
      pressStyle={held ? undefined : { opacity: 0.8 }}>
      {inCard ? (
        <SurahMedallion surah={row.surah} />
      ) : (
        <ReciterMark name={row.voice?.reciter ?? ""} size={QURAN_LISTEN_SIZE.SHEET_MARK} />
      )}
      <VStack flex={1} minWidth={0}>
        <SurahName name={localizedSurahName(row.surah)} size="md" />
        {row.voice ? (
          <PlaceLine
            reciter={row.voice.reciter}
            style={row.voice.style}
            position={row.position}
            finished={row.finished}
          />
        ) : null}
        {row.hold ? (
          <Text size="helper" color="$muted">
            {t(LIBRARY_HOLD_KEY[row.hold])}
          </Text>
        ) : null}
      </VStack>
      {inCard && !held ? <Icon as={Play} size="sm" color="$accentText" /> : null}
    </Pressable>
  );
};
