import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Box } from "@/components/ui/box";
import { ScreenHeader } from "@/components/ui/screen-header";
import { ScreenContent } from "@/components/ui/screen-content";
import { ScreenSky, SkyOccluder, SkyScrollView } from "@/components/ui/sky-background";
import { SegmentedChoice } from "@/components/ui/segmented-choice";
import { IhramGarments } from "@/components/umrah/IhramGarments";
import { UmrahPrepareTopic } from "@/components/umrah/UmrahPrepareScreen";
import { BACK_DESTINATION } from "@/constants/BackDestinations";
import { BelowFixedBar } from "@/contexts/UnderStatusBarContext";
import { UMRAH_AUDIENCE_TEXT } from "@/constants/UmrahGuide";
import { UMRAH_AUDIENCE } from "@/enums/umrah";
import { useUmrahGuideStore } from "@/stores/umrahGuide";

/** The two sets the switch moves between. */
const ONE_SET = [UMRAH_AUDIENCE.MAN, UMRAH_AUDIENCE.WOMAN] as const;
type OneSet = (typeof ONE_SET)[number];

/** The Ihram garments, opening on the guide's choice; for both, both sets. */
const PrepareIhramScreen = () => {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const audience = useUmrahGuideStore((state) => state.selectedGender);
  // A look at the other set; the guide's own choice stays as it is.
  const defaultSet = audience === UMRAH_AUDIENCE.WOMAN ? UMRAH_AUDIENCE.WOMAN : UMRAH_AUDIENCE.MAN;
  const [shown, setShown] = useState<OneSet>(defaultSet);
  const [savedAudience, setSavedAudience] = useState(audience);
  if (savedAudience !== audience) {
    setSavedAudience(audience);
    setShown(defaultSet);
  }
  const oneSet = audience === UMRAH_AUDIENCE.MAN || audience === UMRAH_AUDIENCE.WOMAN;

  const content = (
    <ScreenSky>
      <Box paddingTop={insets.top}>
        <SkyOccluder>
          <ScreenHeader
            variant="bar"
            title={t("umrah.prepare.garments.title")}
            back={{ fallback: BACK_DESTINATION.UMRAH_PREPARE }}
          />
        </SkyOccluder>
      </Box>
      <BelowFixedBar>
        <SkyScrollView contentContainerStyle={{ paddingBottom: insets.bottom }}>
          <SkyOccluder column>
            <ScreenContent paddingTop="$group" paddingBottom="$section" gap="$section">
              {oneSet ? (
                <SegmentedChoice
                  options={ONE_SET}
                  value={shown}
                  onChange={setShown}
                  accessibilityLabel={t("umrah.prepare.garments.for")}
                  label={(option) => t(UMRAH_AUDIENCE_TEXT[option].title)}
                />
              ) : null}
              <IhramGarments audience={oneSet ? shown : audience} />
            </ScreenContent>
          </SkyOccluder>
        </SkyScrollView>
      </BelowFixedBar>
    </ScreenSky>
  );

  return <UmrahPrepareTopic>{content}</UmrahPrepareTopic>;
};

export default PrepareIhramScreen;
