import { useEffect, useRef, useState } from "react";
import type { HostInstance } from "react-native";
import { useTranslation } from "react-i18next";

import EngineDownloadControls from "@/components/quran/engine/settings/EngineDownloadControls";
import { Button } from "@/components/ui/button";
import { BUTTON_INTENT } from "@/components/ui/button/intents";
import { ButtonPair } from "@/components/ui/button-pair";
import { Text } from "@/components/ui/text";
import { HStack } from "@/components/ui/hstack";
import { TextAction } from "@/components/ui/text-action";
import { VStack } from "@/components/ui/vstack";
import { engineOfflineCopy } from "@/constants/EngineMushafs";
import { DownloadStatus } from "@/enums/quran";
import { focusOn } from "@/utils/accessibilityFocus";
import { formatFileSizeLocale, wholeMegabytes, wholeMegabytesLabel } from "@/utils/number";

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
  const size = sizeBytes ? wholeMegabytesLabel(sizeBytes, t) : "";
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

  const line = (() => {
    if (status === DownloadStatus.PAUSED) return t("quran.download.paused");
    if (status === DownloadStatus.ERROR) return t("quran.engine.failed");
    if (status !== DownloadStatus.DOWNLOADING || !sizeBytes) return null;
    return t("quran.download.sizeProgress", {
      downloaded: wholeMegabytes(sizeBytes * progress),
      total: wholeMegabytes(sizeBytes),
    });
  })();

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
    if (status !== DownloadStatus.IDLE) {
      return (
        <EngineDownloadControls
          name={heading}
          status={status}
          progress={progress}
          sizeBytes={sizeBytes}
          start={download}
          pause={pause}>
          {line ? (
            <Text size="sm" color={status === DownloadStatus.ERROR ? "$fg" : "$muted"}>
              {line}
            </Text>
          ) : null}
        </EngineDownloadControls>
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
      {offline && status !== DownloadStatus.COMPLETE ? (
        <Text size="sm" color="$muted">
          {t(engineOfflineCopy(resumesOnline))}
        </Text>
      ) : null}
      {body}
    </VStack>
  );
};

export default MushafOnPhoneRow;
