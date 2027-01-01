import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { SkyOccluder } from "@/components/ui/sky-background";
import { Text } from "@/components/ui/text";
import { VStack } from "@/components/ui/vstack";
import { HairFingertip } from "@/components/umrah/illustrations/HairFingertip";
import { HairHeads } from "@/components/umrah/illustrations/HairHeads";
import { KaabaPlan } from "@/components/umrah/illustrations/KaabaPlan";
import { Masa } from "@/components/umrah/illustrations/Masa";
import { UmrahRoundRing } from "@/components/umrah/UmrahRoundRing";
import { UMRAH_LAPS, UMRAH_STAGES } from "@/constants/UmrahGuide";
import { UMRAH_LARGE, UMRAH_LARGE_PART } from "@/constants/UmrahLarge";
import { UMRAH_COUNTED_RITE, UMRAH_STAGE, type Gender } from "@/enums/umrah";
import { useAppStore } from "@/stores/app";
import { usePreferencesStore } from "@/stores/preferences";
import type { ActiveProgress } from "@/types/umrah";
import { localizeDigits } from "@/utils/digits";
import { showsMen } from "@/utils/umrahAudience";
import { lapsCounted, lapStepOf, lapUnderWay, saiDirectionOf } from "@/utils/umrahLaps";
import { finishedRiteOf } from "@/utils/umrahResume";

type Props = {
  progress: ActiveProgress | null;
  audience: Gender | null;
  /** The width the drawing has. */
  room: number;
  /** The tawaf ring's size; the other drawings take theirs from it. */
  size: number;
};

/** The sky's sun or moon dims behind the drawing, and only there. */
const OnSky = ({ width, children }: { width: number; children: ReactNode }) => (
  <SkyOccluder testID={UMRAH_LARGE_PART.COVER} style={{ alignSelf: "center", width }}>
    {children}
  </SkyOccluder>
);

/** The rite the person is on as one large drawing, its laps counted on it. */
export const UmrahRiteDrawing = ({ progress, audience, room, size }: Props) => {
  const { t } = useTranslation();
  const locale = useAppStore((state) => state.locale);
  const western = usePreferencesStore((state) => state.useWesternNumerals);
  const digits = (n: number) => localizeDigits(String(n), locale, western);

  const wide = Math.min(room, Math.round(size * UMRAH_LARGE.wide));
  const kaaba = (
    <OnSky width={size}>
      <KaabaPlan width={size} decorative />
    </OnSky>
  );

  const rite = progress ? UMRAH_STAGES[progress.currentStageIndex]?.id : undefined;
  if (!progress || !rite || rite === UMRAH_STAGE.IHRAM) return kaaba;
  if (rite === UMRAH_STAGE.TAHALLUL) {
    const Hair = showsMen(audience) ? HairHeads : HairFingertip;
    return (
      <OnSky width={wide}>
        <Hair width={wide} decorative />
      </OnSky>
    );
  }

  const counted = lapsCounted(progress, rite);
  const lap = lapUnderWay(counted);
  const shown = lap ?? UMRAH_LAPS;
  const ordinal = t(`a11y.umrah.ordinal.${shown}`);
  // A finished rite and the steps before the first lap have none under way.
  const begun =
    lap === null ||
    (finishedRiteOf(progress) === null && (counted > 0 || lapStepOf(progress) !== null));
  if (rite === UMRAH_COUNTED_RITE.TAWAF) {
    if (!begun) return kaaba;
    return (
      <OnSky width={size}>
        <UmrahRoundRing
          counted={counted}
          numberText={digits(shown)}
          totalText={digits(UMRAH_LAPS)}
          label={lap ? t("a11y.umrah.count.tawafRing", { ordinal }) : t("umrah.count.allRounds")}
          size={size}
        />
      </OnSky>
    );
  }
  if (!begun) {
    return (
      <OnSky width={wide}>
        <Masa audience={audience} width={wide} decorative />
      </OnSky>
    );
  }
  return (
    <OnSky width={wide}>
      <VStack gap="$2.5">
        <Text
          size="lg"
          fontWeight="600"
          color="$mutedSky"
          textAlign="center"
          accessibilityLabel={lap ? t("a11y.umrah.count.saiLap", { ordinal }) : undefined}>
          {lap
            ? t("umrah.count.lapOf", { number: digits(shown), total: digits(UMRAH_LAPS) })
            : t("umrah.count.allLaps")}
        </Text>
        <Masa audience={audience} toward={saiDirectionOf(shown)} width={wide} />
      </VStack>
    </OnSky>
  );
};
