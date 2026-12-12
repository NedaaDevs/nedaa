import { useTranslation } from "react-i18next";

import { HStack } from "@/components/ui/hstack";
import { Text } from "@/components/ui/text";
import { VStack } from "@/components/ui/vstack";
import { DrawingKey } from "@/components/umrah/DrawingKey";
import IhramFemale from "@/components/umrah/illustrations/IhramFemale";
import IhramMale from "@/components/umrah/illustrations/IhramMale";
import type { Gender } from "@/enums/umrah";
import { showsMen, showsWomen } from "@/utils/umrahAudience";

const FIGURE_SIZE = 168;

const GARMENTS = {
  men: {
    title: "umrah.prepare.ihram.menTitle",
    items: ["umrah.prepare.ihram.menRida", "umrah.prepare.ihram.menIzar"],
    rules: "umrah.prepare.ihram.menRules",
    Figure: IhramMale,
  },
  women: {
    title: "umrah.prepare.ihram.womenTitle",
    items: ["umrah.prepare.ihram.womenHijab", "umrah.prepare.ihram.womenHands"],
    rules: "umrah.prepare.ihram.womenClothing",
    Figure: IhramFemale,
  },
} as const;

type Set = (typeof GARMENTS)[keyof typeof GARMENTS];

/** One set of garments: its figure, then what to wear and what to avoid. */
const GarmentSet = ({ set, headed }: { set: Set; headed: boolean }) => {
  const { t } = useTranslation();
  const { Figure } = set;
  return (
    <VStack gap="$3">
      {headed ? (
        <Text size="md" bold color="$fg" accessibilityRole="header">
          {t(set.title)}
        </Text>
      ) : null}
      <HStack
        justifyContent="center"
        accessible={false}
        importantForAccessibility="no-hide-descendants">
        <Figure size={FIGURE_SIZE} />
      </HStack>
      <VStack gap="$2.5">
        <DrawingKey rows={set.items.map((text) => ({ text }))} />
        <Text size="helper" typography="helper" color="$mutedSky">
          {t(set.rules)}
        </Text>
      </VStack>
    </VStack>
  );
};

/** The Ihram garments for the audience; shown together, each set is headed. */
export const IhramGarments = ({ audience }: { audience: Gender | null }) => {
  const men = showsMen(audience);
  const women = showsWomen(audience);
  const headed = men && women;
  return (
    <VStack gap="$section">
      {men ? <GarmentSet set={GARMENTS.men} headed={headed} /> : null}
      {women ? <GarmentSet set={GARMENTS.women} headed={headed} /> : null}
    </VStack>
  );
};
