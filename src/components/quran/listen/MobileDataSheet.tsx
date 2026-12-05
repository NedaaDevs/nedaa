import { useCallback, useState } from "react";
import { useTranslation } from "react-i18next";

import {
  Actionsheet,
  ActionsheetCloseButton,
  ActionsheetContent,
  ActionsheetTitle,
} from "@/components/ui/actionsheet";
import { Button } from "@/components/ui/button";
import { HStack } from "@/components/ui/hstack";
import { Text } from "@/components/ui/text";
import { VStack } from "@/components/ui/vstack";
import { useSpendsMobileData } from "@/hooks/useSpendsMobileData";
import type { DownloadOptions } from "@/stores/quranDownload";
import { readNetworkType, spendsMobileData } from "@/utils/network";
import { formatFileSizeLocale } from "@/utils/number";

type Props = {
  isOpen: boolean;
  /** The download's size, already formatted; absent when it isn't known. */
  sizeLabel?: string;
  onChoose: (options: Required<DownloadOptions>) => void;
  onClose: () => void;
};

/** Asks before a download on mobile data; waiting for Wi-Fi comes first. */
export const MobileDataSheet = ({ isOpen, sizeLabel, onChoose, onClose }: Props) => {
  const { t } = useTranslation();
  const choose = (waitForWifi: boolean) => () => {
    onClose();
    onChoose({ waitForWifi });
  };
  return (
    <Actionsheet isOpen={isOpen} onClose={onClose} fitContent>
      <ActionsheetContent>
        <VStack gap="$group">
          <HStack alignItems="center" justifyContent="space-between" gap="$stack">
            <ActionsheetTitle>
              <Text size="xl" bold typography="title" color="$fg">
                {t("quran.listen.cellular.title")}
              </Text>
            </ActionsheetTitle>
            <ActionsheetCloseButton onPress={onClose} />
          </HStack>
          <Text size="sm" typography="body" color="$fg">
            {sizeLabel
              ? t("quran.listen.cellular.body", { size: sizeLabel })
              : t("quran.listen.cellular.bodyUnsized")}
          </Text>
          <VStack gap="$2">
            <Button
              size="lg"
              intent="primary"
              onPress={choose(true)}
              accessibilityRole="button"
              accessibilityLabel={t("quran.listen.cellular.wait")}>
              <Button.Text>{t("quran.listen.cellular.wait")}</Button.Text>
            </Button>
            <Button
              size="lg"
              intent="outline"
              onPress={choose(false)}
              accessibilityRole="button"
              accessibilityLabel={t("quran.listen.cellular.now")}>
              <Button.Text>{t("quran.listen.cellular.now")}</Button.Text>
            </Button>
          </VStack>
        </VStack>
      </ActionsheetContent>
    </Actionsheet>
  );
};

type Run = (options?: DownloadOptions) => void;

/**
 * On mobile data a download waits on the sheet. On any other connection it is
 * queued Wi-Fi only at once: only the reader's choice in the sheet lets it use
 * mobile data. Before the first read of the network, the tap reads it.
 */
export const useMobileDataAsk = () => {
  const { t } = useTranslation();
  const spendsNow = useSpendsMobileData();
  const [open, setOpen] = useState(false);
  // Kept after closing, so the sheet's words hold while it slides away.
  const [pending, setPending] = useState<{ bytes: number; run: Run } | null>(null);
  const ask = useCallback(
    (bytes: number, run: Run) => {
      const decide = (spends: boolean) => {
        if (!spends) return run({ waitForWifi: true });
        setPending({ bytes, run });
        setOpen(true);
      };
      if (spendsNow !== undefined) return decide(spendsNow);
      void readNetworkType().then((type) => decide(spendsMobileData(type)));
    },
    [spendsNow]
  );
  const sheet = (
    <MobileDataSheet
      isOpen={open}
      sizeLabel={pending && pending.bytes > 0 ? formatFileSizeLocale(pending.bytes, t) : undefined}
      onChoose={(options) => {
        setOpen(false);
        pending?.run(options);
      }}
      onClose={() => setOpen(false)}
    />
  );
  return { ask, sheet };
};
