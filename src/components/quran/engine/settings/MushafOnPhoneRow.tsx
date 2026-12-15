import { useTranslation } from "react-i18next";

import { Button } from "@/components/ui/button";
import { BUTTON_INTENT } from "@/components/ui/button/intents";
import { Progress, ProgressFilledTrack } from "@/components/ui/progress";
import { Text } from "@/components/ui/text";
import { TextAction } from "@/components/ui/text-action";
import { VStack } from "@/components/ui/vstack";
import { DownloadStatus } from "@/enums/quran";
import { formatFileSizeLocale, formatNumberToLocale } from "@/utils/number";

const MB = 1024 * 1024;

// Nothing is under way, so nothing carries on once back online.
const STARTS_ON_TAP: readonly DownloadStatus[] = [DownloadStatus.IDLE, DownloadStatus.ERROR];

type MushafOnPhoneRowProps = {
  status: DownloadStatus;
  // 0 to 1, of the running download.
  progress: number;
  sizeBytes: number | null;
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

const megabytes = (bytes: number) => formatNumberToLocale(String(Math.round(bytes / MB)));

// The engine page data on this phone: its size, and download, pause, retry
// or delete. One tap starts it, so it also serves as the mobile-data banner.
const MushafOnPhoneRow = ({
  status,
  progress,
  sizeBytes,
  spendsMobileData,
  offline,
  resumesOnline,
  download,
  pause,
  remove,
  note,
}: MushafOnPhoneRowProps) => {
  const { t } = useTranslation();
  const size = sizeBytes ? formatFileSizeLocale(sizeBytes, t) : "";

  const body = (() => {
    if (status === DownloadStatus.COMPLETE) {
      return (
        <>
          <Text size="sm" color="$muted">
            {t("quran.engine.saved", { size })}
          </Text>
          <TextAction
            label={t("common.delete")}
            hint={t("a11y.quran.engine.remove")}
            onPress={remove}
          />
        </>
      );
    }
    if (status === DownloadStatus.DOWNLOADING) {
      return (
        <>
          <Progress
            value={Math.round(progress * 100)}
            size="sm"
            accessible
            accessibilityLabel={t("quran.engine.onPhone")}>
            <ProgressFilledTrack />
          </Progress>
          {sizeBytes ? (
            <Text size="sm" color="$muted">
              {t("quran.download.sizeProgress", {
                downloaded: megabytes(sizeBytes * progress),
                total: megabytes(sizeBytes),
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
      <Text size="md" fontWeight="600" color="$fg">
        {t("quran.engine.onPhone")}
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
