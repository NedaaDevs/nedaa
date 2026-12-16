import { useState } from "react";
import { Pressable } from "react-native";
import { getTokenValue, View, XStack, YStack } from "tamagui";
import { useTranslation } from "react-i18next";
import { Check, Loader, Moon, Trash2 } from "lucide-react-native";

import { ICON_SIZES } from "@/components/ui/icon/sizing";
import { Text } from "@/components/ui/text";
import { MushafVersion, DownloadStatus } from "@/enums/quran";
import { isColoredVersion } from "@/constants/Quran";
import { useQuranStore } from "@/stores/quran";
import { useQuranChromeColors, type QuranChromeColors } from "@/hooks/useQuranChromeColors";
import { QuranDownload } from "@/services/quran-download";
import type { VersionDownloadState } from "@/types/quran";
import { touchFloor, touchPad } from "@/components/ui/pressable/touchPad";

/** The delete marks' drawn sizes: an edition's and its dark set's. */
const TRASH_ICON = 16;
const DARK_TRASH_ICON = 15;

/** The row's end inset that holds the edition's grown delete box. */
const binEnd = () => Math.max(getTokenValue("$3", "space"), touchPad(TRASH_ICON).padding);

interface LibraryRowProps {
  version: MushafVersion;
  state: VersionDownloadState;
  onClose: () => void;
  /** The images alone: no edition choice or download; the place stays. */
  imagesOnly?: boolean;
  /** After a delete where the settings stay open: focus moves to what stays. */
  onDeleted?: () => void;
}

const LibraryRow = ({
  version,
  state,
  onClose,
  imagesOnly = false,
  onDeleted,
}: LibraryRowProps) => {
  const { t } = useTranslation();
  const chrome = useQuranChromeColors();
  const currentVersion = useQuranStore((s) => s.currentVersion);
  const [confirming, setConfirming] = useState(false);
  // Set once Delete is pressed; the row leaves when the store drops it.
  const [deleting, setDeleting] = useState(false);

  const name = t(`quran.version.${version}`);
  const isActive = !imagesOnly && version === currentVersion;
  const isComplete = state.status === DownloadStatus.COMPLETE;
  const isDownloading =
    state.status === DownloadStatus.DOWNLOADING || state.status === DownloadStatus.PAUSED;
  const isError = state.status === DownloadStatus.ERROR;
  const percent = state.progress?.percent ?? 0;

  // The row holds the delete button's grown box at its end.
  const row = (
    <XStack
      alignItems="center"
      justifyContent="space-between"
      minHeight="$target"
      paddingVertical="$2.5"
      paddingStart="$3"
      paddingEnd={binEnd()}
      borderRadius="$control"
      backgroundColor={isActive ? chrome.cardBackground : "transparent"}>
      <XStack alignItems="center" gap="$2" flex={1}>
        {isActive && isComplete && <Check size={ICON_SIZES.md} color={chrome.accent} />}
        <Text fontSize="$3.75" fontWeight={isActive ? "700" : "500"}>
          {name}
        </Text>
        {isDownloading && <Loader size={ICON_SIZES.xs} color={chrome.subtleText} />}
      </XStack>

      {isDownloading ? (
        <Text fontSize="$2.75" color={chrome.subtleText} fontWeight="600">
          {percent}%
        </Text>
      ) : isError ? (
        <Text fontSize="$2.75" color={chrome.accentWarning} fontWeight="600">
          {t("quran.download.retry")}
        </Text>
      ) : isComplete && !confirming && !deleting ? (
        <Pressable
          onPress={() => setConfirming(true)}
          accessibilityRole="button"
          accessibilityLabel={t("quran.settings.deleteVersion", { name })}
          style={touchPad(TRASH_ICON)}>
          <Trash2 size={TRASH_ICON} color={chrome.subtleText} />
        </Pressable>
      ) : null}
    </XStack>
  );

  return (
    <YStack gap="$1.5">
      {imagesOnly ? (
        row
      ) : (
        <Pressable
          onPress={() => {
            if (isComplete) {
              useQuranStore.getState().setCurrentVersion(version);
              onClose();
            } else if (isError) {
              QuranDownload.start(version);
            }
          }}
          accessibilityRole={isComplete ? "radio" : "button"}
          accessibilityState={{ selected: isActive }}
          accessibilityLabel={name}
          style={touchFloor()}>
          {row}
        </Pressable>
      )}

      {confirming && (
        <XStack alignItems="center" gap="$2" paddingHorizontal="$3" paddingBottom="$2">
          <Text fontSize="$2.75" color={chrome.subtleText} flex={1}>
            {t("quran.settings.deleteMessage", { name })}
          </Text>
          <Pressable
            onPress={() => setConfirming(false)}
            accessibilityRole="button"
            accessibilityLabel={t("common.cancel")}
            style={{ ...touchFloor(), alignItems: "center", justifyContent: "center" }}>
            <Text fontSize="$2.75" fontWeight="600" color={chrome.subtleText}>
              {t("common.cancel")}
            </Text>
          </Pressable>
          <Pressable
            onPress={() => {
              QuranDownload.deleteVersion(version, { keepsPlace: imagesOnly });
              setConfirming(false);
              setDeleting(true);
              // The new reader reads on, so its settings stay open.
              if (imagesOnly) onDeleted?.();
              else onClose();
            }}
            accessibilityRole="button"
            accessibilityLabel={t("common.delete")}
            style={{ ...touchFloor(), alignItems: "center", justifyContent: "center" }}>
            <Text fontSize="$2.75" fontWeight="700" color={chrome.accentWarning}>
              {t("common.delete")}
            </Text>
          </Pressable>
        </XStack>
      )}

      {isDownloading && (
        <View
          height={3}
          marginHorizontal="$3"
          backgroundColor={chrome.progressTrack}
          borderRadius={2}
          overflow="hidden">
          <View height={3} width={`${percent}%`} backgroundColor={chrome.accent} borderRadius={2} />
        </View>
      )}

      {isColoredVersion(version) && (isComplete || state.dark) && (
        <DarkSubRow
          version={version}
          state={state}
          chrome={chrome}
          offersDownload={!imagesOnly}
          onDeleted={onDeleted}
        />
      )}
    </YStack>
  );
};

const DarkSubRow = ({
  version,
  state,
  chrome,
  offersDownload,
  onDeleted,
}: {
  version: MushafVersion;
  state: VersionDownloadState;
  chrome: QuranChromeColors;
  offersDownload: boolean;
  onDeleted?: () => void;
}) => {
  const { t } = useTranslation();
  const [confirming, setConfirming] = useState(false);
  const status = state.dark?.status ?? DownloadStatus.IDLE;
  const percent = state.dark?.progress?.percent ?? 0;
  const isComplete = status === DownloadStatus.COMPLETE;
  const isDownloading = status === DownloadStatus.DOWNLOADING || status === DownloadStatus.PAUSED;
  if (!offersDownload && !isComplete && !isDownloading) return null;
  // The images-only list puts this bin under the edition's, and asks below.
  const binColumn = !offersDownload;
  const asksBelow = binColumn && isComplete && confirming;
  const darkName = t("quran.settings.darkMode");
  const deleteLabel = t("quran.settings.deleteVersion", { name: darkName });
  const cancel = (
    <Pressable
      onPress={() => setConfirming(false)}
      style={{ ...touchFloor(), alignItems: "center", justifyContent: "center" }}
      accessibilityRole="button"
      accessibilityLabel={t("common.cancel")}>
      <Text fontSize="$2" color={chrome.subtleText} fontWeight="600">
        {t("common.cancel")}
      </Text>
    </Pressable>
  );
  const remove = (
    <Pressable
      onPress={() => {
        QuranDownload.deleteDark(version);
        setConfirming(false);
        // Without a download to offer, this row goes with its pages.
        if (!offersDownload) onDeleted?.();
      }}
      style={{ ...touchFloor(), alignItems: "center", justifyContent: "center" }}
      accessibilityRole="button"
      accessibilityLabel={t("common.delete")}>
      <Text fontSize="$2" color={chrome.accentWarning} fontWeight="700">
        {t("common.delete")}
      </Text>
    </Pressable>
  );

  const row = (
    <XStack
      alignItems="center"
      justifyContent="space-between"
      paddingStart="$5"
      paddingEnd={binColumn ? binEnd() : "$5"}
      minHeight="$target">
      <XStack alignItems="center" gap="$2">
        <Moon size={ICON_SIZES.xs} color={chrome.subtleText} />
        <Text fontSize="$2.75" color={chrome.subtleText}>
          {t("quran.settings.darkMode")}
        </Text>
      </XStack>

      {isDownloading ? (
        <Text fontSize="$2" color={chrome.subtleText} fontWeight="600">
          {percent}%
        </Text>
      ) : asksBelow ? null : isComplete ? (
        confirming ? (
          <XStack gap="$2" alignItems="center">
            {cancel}
            {remove}
          </XStack>
        ) : binColumn ? (
          <Pressable
            onPress={() => setConfirming(true)}
            style={touchPad(TRASH_ICON)}
            accessibilityRole="button"
            accessibilityLabel={deleteLabel}>
            <Trash2 size={TRASH_ICON} color={chrome.subtleText} />
          </Pressable>
        ) : (
          <Pressable
            onPress={() => setConfirming(true)}
            style={touchPad(DARK_TRASH_ICON)}
            accessibilityRole="button"
            accessibilityLabel={deleteLabel}>
            <Trash2 size={DARK_TRASH_ICON} color={chrome.subtleText} />
          </Pressable>
        )
      ) : (
        <Pressable
          onPress={() => QuranDownload.startDark(version)}
          style={{ ...touchFloor(), alignItems: "center", justifyContent: "center" }}
          accessibilityRole="button"
          accessibilityLabel={t("quran.onboarding.download")}>
          <Text fontSize="$2" color={chrome.accent} fontWeight="700">
            {t("quran.onboarding.download")}
          </Text>
        </Pressable>
      )}
    </XStack>
  );

  if (!asksBelow) return row;
  return (
    <YStack>
      {row}
      <XStack alignItems="center" gap="$2" paddingStart="$5" paddingEnd="$3" paddingBottom="$2">
        <Text fontSize="$2.75" color={chrome.subtleText} flex={1}>
          {t("quran.settings.deleteMessage", { name: darkName })}
        </Text>
        {cancel}
        {remove}
      </XStack>
    </YStack>
  );
};

export default LibraryRow;
