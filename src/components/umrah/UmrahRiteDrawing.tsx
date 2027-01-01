import { useTranslation } from "react-i18next";

import { Text } from "@/components/ui/text";
import { VStack } from "@/components/ui/vstack";
import { HairFingertip } from "@/components/umrah/illustrations/HairFingertip";
import { HairHeads } from "@/components/umrah/illustrations/HairHeads";
import { KaabaPlan } from "@/components/umrah/illustrations/KaabaPlan";
import { Masa } from "@/components/umrah/illustrations/Masa";
import { UmrahRoundRing } from "@/components/umrah/UmrahRoundRing";
import { UMRAH_LAPS, UMRAH_STAGES } from "@/constants/UmrahGuide";
import { UMRAH_LARGE } from "@/constants/UmrahLarge";
import { UMRAH_COUNTED_RITE, UMRAH_STAGE, type Gender } from "@/enums/umrah";
import { useAppStore } from "@/stores/app";
import { usePreferencesStore } from "@/stores/preferences";
import type { ActiveProgress } from "@/types/umrah";
import { localizeDigits } from "@/utils/digits";
import { showsMen } from "@/utils/umrahAudience";
import { lapsCounted, lapUnderWay, saiDirectionOf } from "@/utils/umrahLaps";

type Props = {
  progress: ActiveProgress | null;
  audience: Gender | null;
  /** The width the drawing has. */
  room: number;
  /** The tawaf ring's size; the other drawings take theirs from it. */
  size: number;
};

/** The rite the person is on as one large drawing, its laps counted on it. */
export const UmrahRiteDrawing = ({ progress, audience, room, size }: Props) => {
  const { t } = useTranslation();
  const locale = useAppStore((state) => state.locale);
  const western = usePreferencesStore((state) => state.useWesternNumerals);
  const digits = (n: number) => localizeDigits(String(n), locale, western);

  const wide = Math.min(room, Math.round(size * UMRAH_LARGE.wide));

  const rite = progress ? UMRAH_STAGES[progress.currentStageIndex]?.id : undefined;
  if (!progress || !rite || rite === UMRAH_STAGE.IHRAM) {
    return <KaabaPlan width={size} decorative />;
  }
  if (rite === UMRAH_STAGE.TAHALLUL) {
    const Hair = showsMen(audience) ? HairHeads : HairFingertip;
    return <Hair width={wide} decorative />;
  }

  const counted = lapsCounted(progress, rite);
  const lap = lapUnderWay(counted);
  const shown = lap ?? UMRAH_LAPS;
  const ordinal = t(`a11y.umrah.ordinal.${shown}`);
  if (rite === UMRAH_COUNTED_RITE.TAWAF) {
    return (
      <UmrahRoundRing
        counted={counted}
        numberText={digits(shown)}
        totalText={digits(UMRAH_LAPS)}
        label={lap ? t("a11y.umrah.count.tawafRing", { ordinal }) : t("umrah.count.allRounds")}
        size={size}
      />
    );
  }
  return (
    <VStack
      gap="$2.5"
      accessible
      accessibilityRole="image"
      accessibilityLabel={
        lap ? t("a11y.umrah.count.saiLap", { ordinal }) : t("umrah.count.allLaps")
      }>
      <Text size="lg" fontWeight="600" color="$mutedSky" textAlign="center">
        {lap
          ? t("umrah.count.lapOf", { number: digits(shown), total: digits(UMRAH_LAPS) })
          : t("umrah.count.allLaps")}
      </Text>
      <Masa audience={audience} toward={saiDirectionOf(shown)} width={wide} />
    </VStack>
  );
};
