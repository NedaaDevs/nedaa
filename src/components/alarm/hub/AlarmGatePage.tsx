import { useTranslation } from "react-i18next";
import type { LucideIcon } from "lucide-react-native";

import { Box } from "@/components/ui/box";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { Progress, ProgressFilledTrack } from "@/components/ui/progress";
import { ScreenContent } from "@/components/ui/screen-content";
import { SkyOccluder } from "@/components/ui/sky-background";
import type { StateAction } from "@/components/ui/state-panel";
import { Text } from "@/components/ui/text";
import { VStack } from "@/components/ui/vstack";
import { ALARM_GATE_MAX_WIDTH, ALARM_HUB_PART } from "@/constants/AlarmHub";
import type { AlarmPermissionId } from "@/constants/Alarm";
import type { AlarmPermission } from "@/utils/alarmPermissions";

export type GateSteps = { items: readonly AlarmPermission[]; current: AlarmPermissionId };

type Props = {
  icon: LucideIcon;
  title: string;
  body: string;
  /** The way on; `testID` marks it for the CI flows. */
  action: StateAction & { testID?: string };
  /** Passes the page for this visit; a page the alarm needs has none. */
  pass?: StateAction;
  /** Every permission, the one this page asks for marked; done ones fill the bar. */
  steps?: GateSteps;
};

/** One thing the alarms wait on, and the way to it, one page at a time. */
export const AlarmGatePage = ({ icon, title, body, action, pass, steps }: Props) => {
  const { t } = useTranslation();
  const total = steps?.items.length ?? 0;
  const granted = steps?.items.filter((item) => item.granted).length ?? 0;

  return (
    <ScreenContent flex={1} justifyContent="center" alignItems="center" paddingBottom="$section">
      <SkyOccluder>
        <VStack alignItems="center" width="100%" maxWidth={ALARM_GATE_MAX_WIDTH} gap="$5">
          <Box
            width="$16"
            height="$16"
            borderRadius="$pill"
            backgroundColor="$tile"
            alignItems="center"
            justifyContent="center">
            <Icon as={icon} size="xl" color="$accent" />
          </Box>

          <VStack gap="$2" alignItems="center">
            <Text size="2xl" bold typography="title" color="$fg" textAlign="center">
              {title}
            </Text>
            <Text size="md" typography="helper" color="$mutedSky" textAlign="center">
              {body}
            </Text>
          </VStack>

          {total > 1 ? (
            <Progress
              testID={ALARM_HUB_PART.GATE_PROGRESS}
              value={granted}
              min={0}
              max={total}
              size="xs"
              backgroundColor="$tile"
              accessibilityLabel={t("a11y.alarm.setupProgress", { granted, total })}>
              <ProgressFilledTrack backgroundColor="$accent" />
            </Progress>
          ) : null}

          <VStack gap="$inline" width="100%">
            <Button
              testID={action.testID}
              size="lg"
              borderRadius="$pill"
              onPress={action.onPress}
              accessibilityLabel={action.label}
              accessibilityHint={action.hint}>
              <Button.Text>{action.label}</Button.Text>
            </Button>
            {pass ? (
              <Button
                intent="outline"
                size="lg"
                borderRadius="$pill"
                onPress={pass.onPress}
                accessibilityLabel={pass.label}
                accessibilityHint={pass.hint}>
                <Button.Text>{pass.label}</Button.Text>
              </Button>
            ) : null}
          </VStack>
        </VStack>
      </SkyOccluder>
    </ScreenContent>
  );
};
