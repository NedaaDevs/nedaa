import { useTranslation } from "react-i18next";
import { Info } from "lucide-react-native";

import { Box } from "@/components/ui/box";
import { HStack } from "@/components/ui/hstack";
import { Icon, type IconProps } from "@/components/ui/icon";
import { Text } from "@/components/ui/text";

type Props = { icon: IconProps["as"]; children: string };

/** A quiet line under the calendar's dates, led by a small icon. */
export const HijriNote = ({ icon, children }: Props) => (
  <HStack gap="$inline" alignItems="flex-start">
    <Box marginTop="$0.5">
      <Icon as={icon} size="sm" color="$muted" />
    </Box>
    <Text size="helper" color="$muted" flex={1}>
      {children}
    </Text>
  </HStack>
);

/** That the dates are calculated and a sighting may differ. */
export const SightingNote = () => {
  const { t } = useTranslation();
  return <HijriNote icon={Info}>{t("hijriCalendar.sighting")}</HijriNote>;
};
