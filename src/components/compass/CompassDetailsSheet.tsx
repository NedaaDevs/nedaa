import { RefreshCw } from "lucide-react-native";
import { useTranslation } from "react-i18next";

import { Actionsheet, ActionsheetContent } from "@/components/ui/actionsheet";
import { Button } from "@/components/ui/button";
import { HStack } from "@/components/ui/hstack";
import { Text } from "@/components/ui/text";
import { VStack } from "@/components/ui/vstack";

type SecondaryColor = "$typographySecondary" | "$mutedSky";

type DetailRowProps = {
  secondaryColor: SecondaryColor;
  label: string;
  value: string;
};

const DetailRow = ({ label, value, secondaryColor }: DetailRowProps) => (
  <HStack justifyContent="space-between" alignItems="center" gap="$3" minHeight={44}>
    <Text size="sm" color={secondaryColor}>
      {label}
    </Text>
    <Text size="sm" color="$typography" textAlign="right" flexShrink={1}>
      {value}
    </Text>
  </HStack>
);

/** What the compass reads, shown only while it is usable. */
export type CompassSensorDetails = {
  headingText: string;
  accuracyText: string;
  reliabilityText: string;
  northReferenceText: string;
};

export type CompassDetailsProps = {
  secondaryColor?: SecondaryColor;
  sensor: CompassSensorDetails | null;
  locationText: string | null;
  isRefreshing: boolean;
  canRefreshLocation: boolean;
  onRefreshLocation: () => void;
};

/** The compass and location details, in a pane or in a sheet. */
export const CompassDetails = ({
  secondaryColor = "$typographySecondary",
  sensor,
  locationText,
  isRefreshing,
  canRefreshLocation,
  onRefreshLocation,
}: CompassDetailsProps) => {
  const { t } = useTranslation();

  return (
    <VStack gap="$3">
      <Text size="lg" bold accessibilityRole="header">
        {t("compass.details.title")}
      </Text>

      {sensor !== null && (
        <>
          <DetailRow
            secondaryColor={secondaryColor}
            label={t("compass.details.heading")}
            value={sensor.headingText}
          />
          <DetailRow
            secondaryColor={secondaryColor}
            label={t("compass.details.sensorAccuracy")}
            value={`${sensor.accuracyText} · ${sensor.reliabilityText}`}
          />
          <DetailRow
            secondaryColor={secondaryColor}
            label={t("compass.details.northReference")}
            value={sensor.northReferenceText}
          />
        </>
      )}
      {locationText !== null && (
        <DetailRow
          secondaryColor={secondaryColor}
          label={t("compass.details.location")}
          value={locationText}
        />
      )}

      {canRefreshLocation && (
        <Button
          size="md"
          disabled={isRefreshing}
          onPress={onRefreshLocation}
          accessibilityRole="button"
          accessibilityLabel={t("compass.details.refreshLocation")}
          accessibilityState={{ disabled: isRefreshing }}>
          {isRefreshing ? <Button.Spinner /> : <Button.Icon as={RefreshCw} />}
          <Button.Text>{t("compass.details.refreshLocation")}</Button.Text>
        </Button>
      )}

      <Text size="xs" color={secondaryColor} textAlign="center">
        {t("compass.disclaimer")}
      </Text>
    </VStack>
  );
};

type CompassDetailsSheetProps = Omit<CompassDetailsProps, "secondaryColor"> & {
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

export const CompassDetailsSheet = ({
  open,
  onOpenChange,
  ...details
}: CompassDetailsSheetProps) => (
  <Actionsheet isOpen={open} onClose={() => onOpenChange(false)} fitContent>
    <ActionsheetContent>
      <CompassDetails {...details} />
    </ActionsheetContent>
  </Actionsheet>
);
