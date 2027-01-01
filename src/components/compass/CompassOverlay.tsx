import { MotiView } from "moti";
import { Smartphone } from "lucide-react-native";
import { useTranslation } from "react-i18next";

import { Card } from "@/components/ui/card";
import { Icon } from "@/components/ui/icon";
import { Text } from "@/components/ui/text";
import { VStack } from "@/components/ui/vstack";
import { CompassOverlayVariant, type CompassOverlayVariantValue } from "@/enums/compass";

/** Inset of the glass disc from the dial's edge, inside the tick ring. */
const BACKING_INSET = "11%";

type CompassOverlayProps = {
  variant: CompassOverlayVariantValue;
  reduceMotion: boolean;
  /** Whether the dial under it has room for larger type. */
  large?: boolean;
};

/** A hint over a dimmed dial; no actions, and the screen decides when. */
export const CompassOverlay = ({ variant, reduceMotion, large = false }: CompassOverlayProps) => {
  const { t } = useTranslation();
  const isCalibrate = variant === CompassOverlayVariant.CALIBRATE;

  return (
    <VStack
      position="absolute"
      top={0}
      bottom={0}
      left={0}
      right={0}
      pointerEvents="none"
      accessibilityLiveRegion="polite">
      {/* A glass disc inside the tick ring keeps the text clear of the dial. */}
      <Card
        position="absolute"
        top={BACKING_INSET}
        bottom={BACKING_INSET}
        left={BACKING_INSET}
        right={BACKING_INSET}
        borderRadius="$pill"
        alignItems="center"
        justifyContent="center"
        gap="$3"
        paddingHorizontal="$6">
        {/* The phone sways to show the motion; still under Reduce Motion. */}
        <MotiView
          {...(reduceMotion || !isCalibrate
            ? {}
            : {
                from: { translateX: -14, rotate: "-12deg" },
                animate: { translateX: 14, rotate: "12deg" },
                transition: { type: "timing", duration: 900, loop: true },
              })}>
          <Icon as={Smartphone} size={large ? "3xl" : "xl"} color="$accent" />
        </MotiView>
        <Text size={large ? "heading" : "headline"} fontWeight="600" textAlign="center" color="$fg">
          {isCalibrate ? t("compass.calibrateTitle") : t("compass.holdFlat")}
        </Text>
        {isCalibrate && (
          <Text size={large ? "md" : "helper"} color="$muted" textAlign="center">
            {t("compass.calibrationNote")}
          </Text>
        )}
      </Card>
    </VStack>
  );
};
