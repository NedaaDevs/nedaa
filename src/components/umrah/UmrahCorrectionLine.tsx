import type { Ref } from "react";
import { useTranslation } from "react-i18next";
import type { HostInstance } from "react-native";
import { Info } from "lucide-react-native";

import { Box } from "@/components/ui/box";
import { HStack } from "@/components/ui/hstack";
import { Icon } from "@/components/ui/icon";
import { Text } from "@/components/ui/text";
import { useRiteName } from "@/components/umrah/UmrahRiteTime";
import { UMRAH_TIME_ZONE } from "@/constants/UmrahGuide";
import { UMRAH_TIME_EDGE } from "@/enums/umrah";
import { useClockTime } from "@/hooks/useClockTime";
import type { UmrahRecord } from "@/types/umrah";
import { correctionChanges } from "@/utils/umrahCorrection";

export const UMRAH_CORRECTION_LINE = "umrah-correction-line";

const MOVED_KEY = {
  [UMRAH_TIME_EDGE.START]: "umrah.correction.movedStart",
  [UMRAH_TIME_EDGE.END]: "umrah.correction.movedEnd",
} as const;

/** What a record's correction moved, drawn and spoken; null if uncorrected. */
export const useCorrectionSaid = (record: UmrahRecord | null) => {
  const { t } = useTranslation();
  const clock = useClockTime();
  const riteName = useRiteName();
  if (!record || record.correctedAt === null) return null;
  const changes = correctionChanges(record);
  const said = (form: keyof ReturnType<typeof clock>) =>
    [
      ...changes.map((change) => {
        return t(MOVED_KEY[change.edge], {
          rite: riteName(change.rite),
          from: clock(change.from, UMRAH_TIME_ZONE)[form],
          to: clock(change.to, UMRAH_TIME_ZONE)[form],
        });
      }),
      t("umrah.correction.final"),
    ].join(" ");
  return { shown: said("shown"), spoken: said("spoken") };
};

/** A quiet note about a record: an info mark, then the words. */
type NoteProps = { shown: string; spoken?: string; testID: string; ref?: Ref<HostInstance | null> };

export const UmrahNoteLine = ({ shown, spoken, testID, ref }: NoteProps) => (
  <HStack
    ref={ref}
    testID={testID}
    accessible
    accessibilityLabel={spoken ?? shown}
    gap="$2"
    alignItems="flex-start">
    <Box paddingTop="$0.5">
      <Icon as={Info} size="sm" color="$mutedSky" />
    </Box>
    <Text flex={1} size="label" typography="helper" color="$mutedSky">
      {shown}
    </Text>
  </HStack>
);

/** What a record's one correction moved, and that it is spent. */
type Props = { record: UmrahRecord; ref?: Ref<HostInstance | null> };

export const UmrahCorrectionLine = ({ record, ref }: Props) => {
  const said = useCorrectionSaid(record);
  if (!said) return null;
  return (
    <UmrahNoteLine
      ref={ref}
      testID={UMRAH_CORRECTION_LINE}
      shown={said.shown}
      spoken={said.spoken}
    />
  );
};
