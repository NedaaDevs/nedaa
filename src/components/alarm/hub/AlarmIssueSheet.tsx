import { useTranslation } from "react-i18next";
import {
  BellOff,
  CircleHelp,
  ClockAlert,
  ShieldAlert,
  VolumeOff,
  type LucideIcon,
} from "lucide-react-native";

import {
  Actionsheet,
  ActionsheetCloseButton,
  ActionsheetContent,
  ActionsheetTitle,
} from "@/components/ui/actionsheet";
import { HStack } from "@/components/ui/hstack";
import { ListGroup } from "@/components/ui/list-group";
import { ListRow, LIST_ROW_VARIANT } from "@/components/ui/list-row";
import { Text } from "@/components/ui/text";
import { VStack } from "@/components/ui/vstack";
import { ALARM_ISSUE_LABEL_KEY } from "@/constants/AlarmHub";
import { ISSUE_CATEGORIES, type IssueCategory } from "@/utils/alarmReport";

const ISSUE_ICON: Record<IssueCategory, LucideIcon> = {
  alarm_not_firing: BellOff,
  wrong_time: ClockAlert,
  no_sound: VolumeOff,
  cant_dismiss: ShieldAlert,
  other: CircleHelp,
};

type Props = {
  isOpen: boolean;
  onClose: () => void;
  onPick: (category: IssueCategory) => void;
};

/** Asks what went wrong with an alarm, before the report is written. */
export const AlarmIssueSheet = ({ isOpen, onClose, onPick }: Props) => {
  const { t } = useTranslation();

  return (
    <Actionsheet isOpen={isOpen} onClose={onClose} fitContent>
      <ActionsheetContent>
        <VStack gap="$group">
          <HStack alignItems="center" justifyContent="space-between" gap="$stack">
            <ActionsheetTitle>
              <Text size="lg" bold typography="title" color="$fg">
                {t("alarm.report.title")}
              </Text>
            </ActionsheetTitle>
            <ActionsheetCloseButton onPress={onClose} />
          </HStack>
          <ListGroup>
            {ISSUE_CATEGORIES.map((issue) => (
              <ListRow
                key={issue}
                variant={LIST_ROW_VARIANT.GROUPED}
                icon={ISSUE_ICON[issue]}
                tile
                title={t(ALARM_ISSUE_LABEL_KEY[issue])}
                onPress={() => onPick(issue)}
              />
            ))}
          </ListGroup>
        </VStack>
      </ActionsheetContent>
    </Actionsheet>
  );
};
