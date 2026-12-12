import { useState } from "react";
import { useTranslation } from "react-i18next";
import { AlarmClock } from "lucide-react-native";
import { TimerPage, useTimerLabel } from "@/components/audio/PlaybackTimer";
import {
  Actionsheet,
  ActionsheetCloseButton,
  ActionsheetContent,
  ActionsheetTitle,
} from "@/components/ui/actionsheet";
import { HStack } from "@/components/ui/hstack";
import { Text } from "@/components/ui/text";
import { VStack } from "@/components/ui/vstack";
import type { TimerItem } from "@/constants/AudioPlayer";

/**
 * The Timer entry for a screen header: an action in the header's shape and
 * the sheet it opens. The caller renders `sheet` once on its screen.
 */
export const useTimerHeaderEntry = (item: TimerItem) => {
  const { t } = useTranslation();
  const label = useTimerLabel(item);
  const [open, setOpen] = useState(false);
  const name = t("quran.listen.timer.name");
  const close = () => setOpen(false);
  return {
    action: {
      icon: AlarmClock,
      label,
      hint: t("a11y.audioPlayer.timerHint"),
      onPress: () => setOpen(true),
    },
    sheet: (
      <Actionsheet isOpen={open} onClose={close} fitContent>
        <ActionsheetContent>
          <VStack gap="$group">
            <HStack alignItems="center" justifyContent="space-between" gap="$stack">
              <ActionsheetTitle>
                <Text size="xl" bold typography="title" color="$fg">
                  {name}
                </Text>
              </ActionsheetTitle>
              <ActionsheetCloseButton onPress={close} />
            </HStack>
            {open ? <TimerPage item={item} onDone={close} /> : null}
          </VStack>
        </ActionsheetContent>
      </Actionsheet>
    ),
  };
};
