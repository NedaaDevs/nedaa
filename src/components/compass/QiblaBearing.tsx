import { useTranslation } from "react-i18next";

import { Card } from "@/components/ui/card";
import { HStack } from "@/components/ui/hstack";
import { ListGroup } from "@/components/ui/list-group";
import { ListRow } from "@/components/ui/list-row";
import { Text } from "@/components/ui/text";
import { VStack } from "@/components/ui/vstack";

type QiblaBearingProps = {
  /** The bearing as read: degrees and the compass point. */
  bearingText: string;
  /** The bearing in whole degrees, spoken as a count. */
  bearingDegrees: number;
  distanceText: string | null;
  /** Draws the two facts side by side, at a size read from a stand. */
  large?: boolean;
};

type FactProps = { label: string; value: string; spokenValue?: string };

/** One fact in large type, read as one element. */
const Fact = ({ label, value, spokenValue = value }: FactProps) => {
  const { t } = useTranslation();
  return (
    <VStack
      flex={1}
      gap="$1"
      accessible
      accessibilityLabel={t("a11y.join", { first: label, second: spokenValue })}>
      <Text size="md" color="$mutedSky">
        {label}
      </Text>
      <Text size="heading" fontWeight="600" color="$fg">
        {value}
      </Text>
    </VStack>
  );
};

/** The Qibla bearing and the distance to the Kaaba, in one card. */
export const QiblaBearing = ({
  bearingText,
  bearingDegrees,
  distanceText,
  large = false,
}: QiblaBearingProps) => {
  const { t } = useTranslation();
  const bearingLabel = t("compass.details.qibla");
  const distanceLabel = t("compass.details.distance");
  const spokenBearing = t("a11y.compass.degrees", { count: bearingDegrees });

  if (large) {
    return (
      <Card padding="$5">
        <HStack gap="$5">
          <Fact label={bearingLabel} value={bearingText} spokenValue={spokenBearing} />
          {distanceText !== null && <Fact label={distanceLabel} value={distanceText} />}
        </HStack>
      </Card>
    );
  }

  return (
    <ListGroup>
      <ListRow title={bearingLabel} status={bearingText} spokenStatus={spokenBearing} item />
      {distanceText !== null && <ListRow title={distanceLabel} status={distanceText} item />}
    </ListGroup>
  );
};
