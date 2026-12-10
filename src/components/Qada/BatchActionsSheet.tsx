import { useState } from "react";
import { AccessibilityInfo } from "react-native";
import { useTranslation } from "react-i18next";

import {
  Actionsheet,
  ActionsheetCloseButton,
  ActionsheetContent,
  ActionsheetTitle,
} from "@/components/ui/actionsheet";
import { MessageToast } from "@/components/feedback/MessageToast";
import { Button } from "@/components/ui/button";
import { HStack } from "@/components/ui/hstack";
import { Text } from "@/components/ui/text";
import { VStack } from "@/components/ui/vstack";
import { HAPTIC_FEEDBACK } from "@/constants/Haptics";
import { useBatchText } from "@/hooks/useBatchText";
import { useHaptic } from "@/hooks/useHaptic";
import type { QadaHistory } from "@/services/qada-db";
import { useQadaStore } from "@/stores/qada";

/** The batch to act on; null closes the sheet. */
type Props = { batch: QadaHistory | null; onClose: () => void };

/** An open batch's actions: record one day, record all of them, or remove the batch. */
export const BatchActionsSheet = ({ batch, onClose }: Props) => {
  const { t } = useTranslation();
  const batchText = useBatchText();
  const completeEntry = useQadaStore((s) => s.completeEntry);
  const completeSpecificEntry = useQadaStore((s) => s.completeSpecificEntry);
  const deleteEntryWithUndo = useQadaStore((s) => s.deleteEntryWithUndo);
  const restoreDeletedEntry = useQadaStore((s) => s.restoreDeletedEntry);
  const restoreDay = useQadaStore((s) => s.restoreDay);
  const success = useHaptic(HAPTIC_FEEDBACK.SUCCESS);
  const light = useHaptic(HAPTIC_FEEDBACK.LIGHT);
  // The closing sheet keeps showing the batch it was opened for.
  const [shown, setShown] = useState(batch);
  if (batch && batch !== shown) setShown(batch);

  // Every write ends in the same toast: Undo reverses it, then says so.
  const offerUndo = (message: string, undo: () => Promise<boolean>, undone: string) =>
    MessageToast.showInfo(message, {
      action: {
        label: t("athkar.session.undo"),
        onPress: async () => {
          if (!(await undo())) {
            MessageToast.showError(t("qada.saveFailed"));
            return;
          }
          AccessibilityInfo.announceForAccessibility(undone);
        },
      },
    });

  const record = (write: (id: number) => Promise<number | null>, days: number) => async () => {
    if (!batch) return;
    const { id } = batch;
    const { name } = batchText(batch);
    onClose();
    const completionId = await write(id);
    if (completionId === null) {
      MessageToast.showError(t("qada.saveFailed"));
      return;
    }
    // The days go back to this batch, not the oldest open one.
    offerUndo(
      t("qada.batch.recorded", { count: days, name }),
      () => restoreDay(completionId, id),
      t("a11y.qada.daysReturned", { count: days })
    );
    await success();
  };

  const remove = async () => {
    if (!batch) return;
    onClose();
    const deleted = await deleteEntryWithUndo(batch.id);
    if (!deleted) {
      MessageToast.showError(t("qada.saveFailed"));
      return;
    }
    offerUndo(t("qada.removed"), () => restoreDeletedEntry(deleted), t("a11y.qada.batchReturned"));
    await light();
  };

  const text = shown ? batchText(shown) : null;

  return (
    <Actionsheet isOpen={batch !== null} onClose={onClose} fitContent>
      <ActionsheetContent>
        <VStack gap="$group">
          <HStack alignItems="center" justifyContent="space-between" gap="$stack">
            <ActionsheetTitle>
              <Text size="lg" bold typography="title" color="$fg">
                {text?.name}
              </Text>
              <Text size="helper" fontWeight="500" color="$muted">
                {text?.left}
              </Text>
            </ActionsheetTitle>
            <ActionsheetCloseButton onPress={onClose} />
          </HStack>
          <VStack gap="$inline">
            <Button
              size="lg"
              borderRadius="$pill"
              accessibilityLabel={t("qada.batch.recordOne")}
              accessibilityHint={t("a11y.qada.completeOneHint")}
              onPress={record(completeEntry, 1)}>
              <Button.Text>{t("qada.batch.recordOne")}</Button.Text>
            </Button>
            {shown && shown.count > 1 ? (
              <Button
                size="lg"
                intent="outline"
                borderRadius="$pill"
                accessibilityLabel={t("qada.batch.recordAll")}
                accessibilityHint={t("a11y.qada.completeAllHint")}
                onPress={record(completeSpecificEntry, shown.count)}>
                <Button.Text>{t("qada.batch.recordAll")}</Button.Text>
              </Button>
            ) : null}
            <Button
              size="lg"
              intent="destructive"
              accessibilityLabel={t("qada.batch.delete")}
              accessibilityHint={t("a11y.qada.deleteHint")}
              onPress={remove}>
              <Button.Text>{t("qada.batch.delete")}</Button.Text>
            </Button>
          </VStack>
        </VStack>
      </ActionsheetContent>
    </Actionsheet>
  );
};
