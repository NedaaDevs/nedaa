import { useTranslation } from "react-i18next";
import Animated, { FadeIn } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Box } from "@/components/ui/box";
import { ChoiceGroup, ChoiceRow } from "@/components/ui/choice-row";
import { ListGroup } from "@/components/ui/list-group";
import { LIST_ROW_VARIANT } from "@/components/ui/list-row";
import { ScreenHeader } from "@/components/ui/screen-header";
import { ScreenContent } from "@/components/ui/screen-content";
import { ScreenSky, SkyOccluder, SkyScrollView } from "@/components/ui/sky-background";
import { Section } from "@/components/ui/section";
import { Text } from "@/components/ui/text";
import { UmrahMiqatCard } from "@/components/umrah/UmrahMiqatCard";
import { UmrahPrepareTopic } from "@/components/umrah/UmrahPrepareScreen";
import { BACK_DESTINATION } from "@/constants/BackDestinations";
import { BelowFixedBar } from "@/contexts/UnderStatusBarContext";
import { SECTION_KIND } from "@/constants/Section";
import { MIQAT_POINTS } from "@/constants/UmrahMiqat";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { useAppStore } from "@/stores/app";
import { useUmrahGuideStore } from "@/stores/umrahGuide";
import type { MiqatPoint } from "@/types/umrah";
import { miqatName } from "@/utils/umrahMiqat";

/** How long the result takes to fade in once a place is chosen. */
const RESULT_FADE_MS = 160;

const OUTSIDE = MIQAT_POINTS.filter((point) => !point.isInsideMakkah);
const INSIDE = MIQAT_POINTS.filter((point) => point.isInsideMakkah);

/** The miqat, found from where the person comes; the choice is kept. */
const PrepareMiqatScreen = () => {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const reduceMotion = useReducedMotion();
  const locale = useAppStore((state) => state.locale);
  const chosen = useUmrahGuideStore((state) => state.selectedMiqat);
  const choose = useUmrahGuideStore((state) => state.setSelectedMiqat);

  const rows = (points: readonly MiqatPoint[]) =>
    points.map((point) => (
      <ChoiceRow
        key={point.id}
        title={t(point.originKey)}
        subtitle={miqatName(point, locale)}
        selected={chosen === point.id}
        onPress={() => choose(point.id)}
      />
    ));

  const content = (
    <ScreenSky>
      <Box paddingTop={insets.top}>
        <SkyOccluder>
          <ScreenHeader
            variant="bar"
            title={t("umrah.prepare.miqat.title")}
            back={{ fallback: BACK_DESTINATION.UMRAH_PREPARE }}
          />
        </SkyOccluder>
      </Box>
      <BelowFixedBar>
        <SkyScrollView contentContainerStyle={{ paddingBottom: insets.bottom }}>
          <SkyOccluder column>
            <ScreenContent paddingTop="$group" paddingBottom="$section" gap="$section">
              <Text size="lg" bold typography="title" color="$fg" accessibilityRole="header">
                {t("umrah.prepare.miqat.question")}
              </Text>
              {/* One choice of six, set out in two parts. */}
              <ChoiceGroup
                label={t("umrah.prepare.miqat.question")}
                variant={LIST_ROW_VARIANT.GROUPED}
                framed={false}>
                <Section title={t("umrah.prepare.miqat.fromOutside")} kind={SECTION_KIND.LABEL}>
                  <ListGroup>{rows(OUTSIDE)}</ListGroup>
                </Section>
                <Section title={t("umrah.prepare.miqat.insideGroup")} kind={SECTION_KIND.LABEL}>
                  <ListGroup>{rows(INSIDE)}</ListGroup>
                </Section>
              </ChoiceGroup>
              {/* Keyed by the choice, so each new result fades in. */}
              <Animated.View
                key={chosen ?? "none"}
                entering={reduceMotion ? undefined : FadeIn.duration(RESULT_FADE_MS)}>
                <UmrahMiqatCard finder={false} />
              </Animated.View>
            </ScreenContent>
          </SkyOccluder>
        </SkyScrollView>
      </BelowFixedBar>
    </ScreenSky>
  );

  return <UmrahPrepareTopic>{content}</UmrahPrepareTopic>;
};

export default PrepareMiqatScreen;
