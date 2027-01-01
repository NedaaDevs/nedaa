import type { ReactNode } from "react";
import type { ParseKeys } from "i18next";
import { useTranslation } from "react-i18next";

import { Progress, ProgressFilledTrack } from "@/components/ui/progress";
import { TextAction } from "@/components/ui/text-action";
import { VStack } from "@/components/ui/vstack";
import { DownloadStatus } from "@/enums/quran";
import { wholeMegabytesLabel } from "@/utils/number";

const ACTION_COPY = {
  [DownloadStatus.DOWNLOADING]: "quran.download.pause",
  [DownloadStatus.PAUSED]: "quran.download.resume",
  [DownloadStatus.ERROR]: "quran.download.retry",
} as const satisfies Partial<Record<DownloadStatus, ParseKeys>>;

type Props = {
  /** What is downloaded, as the progress bar names it. */
  name: string;
  status: Exclude<DownloadStatus, DownloadStatus.COMPLETE>;
  /** 0 to 1, of the running download. */
  progress: number;
  sizeBytes: number | null;
  /** How the download stands, above its action. */
  children?: ReactNode;
  start: () => void;
  pause: () => void;
};

/**
 * A mushaf download's bar and its one action. The action keeps its place as the
 * status changes, so a screen reader's focus stays on it.
 */
const EngineDownloadControls = ({
  name,
  status,
  progress,
  sizeBytes,
  children,
  start,
  pause,
}: Props) => {
  const { t } = useTranslation();
  const running = status === DownloadStatus.DOWNLOADING;
  const label =
    status === DownloadStatus.IDLE
      ? sizeBytes && t("quran.engine.download", { size: wholeMegabytesLabel(sizeBytes, t) })
      : t(ACTION_COPY[status]);
  return (
    <VStack gap="$2">
      {running ? (
        <Progress value={Math.round(progress * 100)} size="sm" accessible accessibilityLabel={name}>
          <ProgressFilledTrack />
        </Progress>
      ) : null}
      {children}
      {label ? <TextAction label={label} onPress={running ? pause : start} /> : null}
    </VStack>
  );
};

export default EngineDownloadControls;
