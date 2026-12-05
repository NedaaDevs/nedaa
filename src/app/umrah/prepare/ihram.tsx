import { useState } from "react";
import { useTranslation } from "react-i18next";
import { ScrollView } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Background } from "@/components/ui/background";
import { centredOnExpanded, EXPANDED_WIDTH } from "@/components/ui/expanded";
import { ScreenHeader } from "@/components/ui/screen-header";
import { SegmentedChoice } from "@/components/ui/segmented-choice";
import { VStack } from "@/components/ui/vstack";
import { IhramGarments } from "@/components/umrah/IhramGarments";
import { BACK_DESTINATION } from "@/constants/BackDestinations";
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
  const [shown, setShown] = useState<OneSet>(
    audience === UMRAH_AUDIENCE.WOMAN ? UMRAH_AUDIENCE.WOMAN : UMRAH_AUDIENCE.MAN
  );
  const oneSet = audience === UMRAH_AUDIENCE.MAN || audience === UMRAH_AUDIENCE.WOMAN;

  return (
    <Background>
      <ScreenHeader
        variant="bar"
        title={t("umrah.prepare.garments.title")}
        back={{ fallback: BACK_DESTINATION.UMRAH_PREPARE }}
      />
      <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom }}>
        <VStack
          padding="$group"
          paddingBottom="$section"
          gap="$section"
          {...centredOnExpanded(EXPANDED_WIDTH.COLUMN)}>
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
        </VStack>
      </ScrollView>
    </Background>
  );
};

export default PrepareIhramScreen;
