import { useEffect, useRef, useState } from "react";
import type { HostInstance } from "react-native";
import { useTranslation } from "react-i18next";

import { Button } from "@/components/ui/button";
import { BUTTON_INTENT } from "@/components/ui/button/intents";
import { ButtonPair } from "@/components/ui/button-pair";
import { Progress, ProgressFilledTrack } from "@/components/ui/progress";
import { Text } from "@/components/ui/text";
import { HStack } from "@/components/ui/hstack";
import { TextAction } from "@/components/ui/text-action";
import { VStack } from "@/components/ui/vstack";
import { DownloadStatus } from "@/enums/quran";
import { focusOn } from "@/utils/accessibilityFocus";
import { formatFileSizeLocale, wholeMegabytes } from "@/utils/number";

// Nothing is under way, so nothing carries on once back online.
const STARTS_ON_TAP: readonly DownloadStatus[] = [DownloadStatus.IDLE, DownloadStatus.ERROR];

type MushafOnPhoneRowProps = {
  // The mushaf's name, where more than one can be on the phone.
  name?: string;
  status: DownloadStatus;
  // 0 to 1, of the running download.
  progress: number;
  sizeBytes: number | null;
  // The installed pages' size on the phone; the source's is unknown offline.
  savedBytes?: number | null;
  spendsMobileData: boolean | undefined;
  offline: boolean;
  // Whether the download carries on by itself once back online.
  resumesOnline: boolean;
  download: () => void;
  pause: () => void;
  remove: () => void;
  // A line under the title, such as why the page shows as text.
  note?: string;
};

// The engine pages on this phone: size, download, pause, retry, and a delete
// that asks first. One tap starts it, so it is the mobile-data banner too.
export const SAVED_ROW_TEST_ID = "engine-pages-saved-row";

const MushafOnPhoneRow = ({
  name,
  status,
  progress,
  sizeBytes,
  savedBytes = null,
  spendsMobileData,
  offline,
  resumesOnline,
  download,
  pause,
  remove,
  note,
}: MushafOnPhoneRowProps) => {
  const { t } = useTranslation();
  const heading = name ?? t("quran.engine.onPhone");
  const size = sizeBytes ? formatFileSizeLocale(sizeBytes, t) : "";
  const [confirming, setConfirming] = useState(false);
  // The ask ends once the pages leave the phone, so it never comes back stale.
  if (confirming && status !== DownloadStatus.COMPLETE) setConfirming(false);
  // Delete and the ask both leave as the ask closes; the title stays.
  const title = useRef<HostInstance>(null);
  const asked = useRef(false);
  useEffect(() => {
    if (asked.current && !confirming) focusOn(title.current);
    asked.current = confirming;
  }, [confirming]);

  const body = (() => {
    if (status === DownloadStatus.COMPLETE && confirming) {
      return (
        <>
          <Text size="sm" color="$fg">
            {t("quran.settings.deleteMessage", { name: heading })}
          </Text>
          <ButtonPair
            focusFirst
            primary={{
              label: t("common.delete"),
              onPress: () => {
                setConfirming(false);
                remove();
              },
            }}
            secondary={{ label: t("common.cancel"), onPress: () => setConfirming(false) }}
          />
        </>
      );
    }
    if (status === DownloadStatus.COMPLETE) {
      // Delete ends the saved line, as each edition's bin ends its row.
      return (
        <HStack testID={SAVED_ROW_TEST_ID} alignItems="center" gap="$3">
          <Text size="sm" color="$muted" flex={1}>
            {savedBytes
              ? t("quran.engine.saved", { size: formatFileSizeLocale(savedBytes, t) })
              : t("quran.engine.savedPages")}
          </Text>
          {/* Undoes the action's hanging bottom, so it centres on the line. */}
          <VStack marginBottom="$2.5">
            <TextAction
              label={t("common.delete")}
              hint={name ? t("a11y.quran.mushaf.remove", { name }) : t("a11y.quran.engine.remove")}
              onPress={() => setConfirming(true)}
            />
          </VStack>
        </HStack>
      );
    }
    if (status === DownloadStatus.DOWNLOADING) {
      return (
        <>
          <Progress
            value={Math.round(progress * 100)}
            size="sm"
            accessible
            accessibilityLabel={heading}>
            <ProgressFilledTrack />
          </Progress>
          {sizeBytes ? (
            <Text size="sm" color="$muted">
              {t("quran.download.sizeProgress", {
                downloaded: wholeMegabytes(sizeBytes * progress),
                total: wholeMegabytes(sizeBytes),
              })}
            </Text>
          ) : null}
          <TextAction label={t("quran.download.pause")} onPress={pause} />
        </>
      );
    }
    if (status === DownloadStatus.PAUSED) {
      return (
        <>
          <Text size="sm" color="$muted">
            {t("quran.download.paused")}
          </Text>
          <TextAction label={t("quran.download.resume")} onPress={download} />
        </>
      );
    }
    if (status === DownloadStatus.ERROR) {
      return (
        <>
          <Text size="sm" color="$fg">
            {t("quran.engine.failed")}
          </Text>
          <TextAction label={t("quran.download.retry")} onPress={download} />
        </>
      );
    }
    const label = size ? t("quran.engine.download", { size }) : t("quran.engine.onPhone");
    return (
      <>
        {spendsMobileData && size ? (
          <Text size="sm" color="$muted">
            {t("quran.download.cellularWarning", { size })}
          </Text>
        ) : null}
        <Button
          size="md"
          intent={BUTTON_INTENT.PRIMARY}
          onPress={download}
          accessibilityRole="button"
          accessibilityLabel={label}>
          <Button.Text>{label}</Button.Text>
        </Button>
      </>
    );
  })();

  return (
    <VStack gap="$2">
      <Text ref={title} size="md" fontWeight="600" color="$fg">
        {heading}
      </Text>
      {note ? (
        <Text size="sm" color="$fg">
          {note}
        </Text>
      ) : null}
      {offline && resumesOnline ? (
        <Text size="sm" color="$muted">
          {t("quran.engine.offline")}
        </Text>
      ) : null}
      {offline && STARTS_ON_TAP.includes(status) ? (
        <Text size="sm" color="$muted">
          {t("quran.engine.needsConnection")}
        </Text>
      ) : null}
      {body}
    </VStack>
  );
};

export default MushafOnPhoneRow;
