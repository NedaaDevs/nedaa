import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Download, Play, Trash2 } from "lucide-react-native";

import {
  Actionsheet,
  ActionsheetCloseButton,
  ActionsheetContent,
  ActionsheetTitle,
} from "@/components/ui/actionsheet";
import { HStack } from "@/components/ui/hstack";
import { Icon } from "@/components/ui/icon";
import { ListGroup } from "@/components/ui/list-group";
import { Pressable } from "@/components/ui/pressable";
import { Text } from "@/components/ui/text";
import { VStack } from "@/components/ui/vstack";
import { QURAN_LISTEN_SIZE, QURAN_LISTEN_TEST_ID } from "@/constants/QuranListen";
import { formatFileSizeLocale } from "@/utils/number";
import { downloadSpokenLabel } from "@/utils/quranListen";
import { localizedSurahName, metadataFontFamily } from "@/utils/surahName";

/** An action's icon. */
const ACTION_ICON = 22;
/** Arabic surah names in the Quran font read small at the Latin size. */
const SCRIPT_TITLE_SIZE = 28;

type ActionProps = {
  icon: typeof Play;
  label: string;
  /** A second line, such as the space a delete frees. */
  detail?: string;
  /** The spoken name, where it differs from the label. */
  spoken?: string;
  danger?: boolean;
  onPress: () => void;
};

/** One action: an icon, its name and an optional second line. */
const Action = ({ icon, label, detail, spoken, danger, onPress }: ActionProps) => {
  const ink = danger ? "$danger" : "$fg";
  return (
    <Pressable
      onPress={onPress}
      minHeight={QURAN_LISTEN_SIZE.ACTION_MIN_HEIGHT}
      paddingHorizontal="$4"
      justifyContent="center"
      pressStyle={{ backgroundColor: "$pressed" }}
      accessibilityRole="button"
      accessibilityLabel={spoken ?? label}>
      <HStack alignItems="center" gap="$3">
        <Icon as={icon} size={ACTION_ICON} color={ink} />
        <VStack flex={1} minWidth={0}>
          <Text size="lg" color={ink}>
            {label}
          </Text>
          {detail ? (
            <Text size="helper" color="$muted" numeric>
              {detail}
            </Text>
          ) : null}
        </VStack>
      </HStack>
    </Pressable>
  );
};

type Props = {
  /** The surah to act on; null closes the sheet. */
  surah: number | null;
  /** Whether the surah is saved on the device, which offers the delete. */
  saved: boolean;
  /** Whether a download can start or resume, which offers it. */
  downloadable: boolean;
  sizeBytes: number;
  onPlay: (surah: number) => void;
  onDownload: (surah: number) => void;
  onDelete: (surah: number) => void;
  onClose: () => void;
};

/** A row's other actions, opened by a long press. */
export const SurahActionsSheet = ({
  surah,
  saved,
  downloadable,
  sizeBytes,
  onPlay,
  onDownload,
  onDelete,
  onClose,
}: Props) => {
  const { t } = useTranslation();
  const scriptFont = metadataFontFamily();
  // The closing sheet keeps showing the surah it was opened for.
  const [shown, setShown] = useState(surah);
  if (surah !== null && surah !== shown) setShown(surah);
  const name = shown !== null ? localizedSurahName(shown) : "";

  const size = sizeBytes > 0 ? formatFileSizeLocale(sizeBytes, t) : undefined;
  const act = (run: (surah: number) => void) => () => {
    if (surah === null) return;
    onClose();
    run(surah);
  };

  return (
    <Actionsheet isOpen={surah !== null} onClose={onClose} fitContent>
      <ActionsheetContent>
        <VStack testID={QURAN_LISTEN_TEST_ID.ACTIONS} gap="$group">
          <HStack alignItems="center" justifyContent="space-between" gap="$stack">
            <ActionsheetTitle>
              <Text
                size="xl"
                bold
                typography="title"
                color="$fg"
                accessibilityLabel={t("a11y.quran.listen.surahActions", { name })}
                style={
                  scriptFont
                    ? { fontFamily: scriptFont, fontSize: SCRIPT_TITLE_SIZE, fontWeight: "400" }
                    : undefined
                }>
                {name}
              </Text>
            </ActionsheetTitle>
            <ActionsheetCloseButton onPress={onClose} />
          </HStack>
          <ListGroup>
            <Action icon={Play} label={t("common.play")} onPress={act(onPlay)} />
            {downloadable ? (
              <Action
                icon={Download}
                label={t("quran.listen.download")}
                detail={size}
                spoken={downloadSpokenLabel(t, name, sizeBytes)}
                onPress={act(onDownload)}
              />
            ) : null}
            {saved ? (
              <Action
                icon={Trash2}
                label={t("quran.listen.deleteFromDevice")}
                detail={size}
                spoken={t("a11y.quran.listen.deleteSurah", { name })}
                danger
                onPress={act(onDelete)}
              />
            ) : null}
          </ListGroup>
        </VStack>
      </ActionsheetContent>
    </Actionsheet>
  );
};
