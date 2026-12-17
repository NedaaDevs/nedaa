import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Box } from "@/components/ui/box";
import { Callout, CALLOUT_TONE } from "@/components/ui/callout";
import { Disclosure } from "@/components/ui/disclosure";
import { ListGroup } from "@/components/ui/list-group";
import { LIST_ROW_VARIANT, ListRow } from "@/components/ui/list-row";
import { ScreenHeader } from "@/components/ui/screen-header";
import { ScreenContent } from "@/components/ui/screen-content";
import { ScreenSky, SkyOccluder, SkyScrollView } from "@/components/ui/sky-background";
import { Section } from "@/components/ui/section";
import { UmrahPrepareTopic } from "@/components/umrah/UmrahPrepareScreen";
import { BACK_DESTINATION } from "@/constants/BackDestinations";
import { BelowFixedBar } from "@/contexts/UnderStatusBarContext";
import { SECTION_KIND } from "@/constants/Section";
import { IHRAM_PROHIBITIONS } from "@/constants/UmrahProhibitions";
import { AppLocale } from "@/enums/app";
import { UMRAH_AUDIENCE, type Gender } from "@/enums/umrah";
import { useAppStore } from "@/stores/app";
import { usePreferencesStore } from "@/stores/preferences";
import { useUmrahGuideStore } from "@/stores/umrahGuide";
import { localizeDigits } from "@/utils/digits";

/** Each audience's group heading. */
const GROUP_KEY: Record<Gender, string> = {
  [UMRAH_AUDIENCE.BOTH]: "umrah.prepare.prohibitions.both",
  [UMRAH_AUDIENCE.MAN]: "umrah.prepare.prohibitions.menOnly",
  [UMRAH_AUDIENCE.WOMAN]: "umrah.prepare.prohibitions.womenOnly",
};

const forAudience = (audience: Gender) =>
  IHRAM_PROHIBITIONS.filter((item) => item.appliesTo === audience);

/** What Ihram forbids: everyone's first, then by the chosen audience. */
const PrepareProhibitionsScreen = () => {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const locale = useAppStore((state) => state.locale);
  const western = usePreferencesStore((state) => state.useWesternNumerals);
  const audience = useUmrahGuideStore((state) => state.selectedGender);
  const arabic = locale === AppLocale.AR;

  const title = (group: Gender) =>
    t("umrah.prepare.prohibitions.group", {
      group: t(GROUP_KEY[group]),
      count: localizeDigits(String(forAudience(group).length), locale, western),
    });

  const list = (group: Gender): ReactNode => (
    <ListGroup>
      {forAudience(group).map((item) => (
        <ListRow
          key={item.id}
          item
          variant={LIST_ROW_VARIANT.GROUPED}
          title={arabic ? item.titleAr : item.titleEn}
          status={arabic ? item.descriptionAr : item.descriptionEn}
        />
      ))}
    </ListGroup>
  );

  const section = (group: Gender) => (
    <Section key={group} title={title(group)} kind={SECTION_KIND.LABEL}>
      {list(group)}
    </Section>
  );

  // One audience chosen: the other's rulings wait behind a row.
  const other =
    audience === UMRAH_AUDIENCE.MAN
      ? UMRAH_AUDIENCE.WOMAN
      : audience === UMRAH_AUDIENCE.WOMAN
        ? UMRAH_AUDIENCE.MAN
        : null;

  const content = (
    <ScreenSky>
      <Box paddingTop={insets.top}>
        <SkyOccluder>
          <ScreenHeader
            variant="bar"
            title={t("umrah.prepare.prohibitions.title")}
            back={{ fallback: BACK_DESTINATION.UMRAH_PREPARE }}
          />
        </SkyOccluder>
      </Box>
      <BelowFixedBar>
        <SkyScrollView contentContainerStyle={{ paddingBottom: insets.bottom }}>
          <SkyOccluder column>
            <ScreenContent paddingTop="$group" paddingBottom="$section" gap="$section">
              {section(UMRAH_AUDIENCE.BOTH)}
              {other && audience ? (
                <>
                  {section(audience)}
                  <Disclosure title={title(other)} quiet>
                    {list(other)}
                  </Disclosure>
                </>
              ) : (
                <>
                  {section(UMRAH_AUDIENCE.MAN)}
                  {section(UMRAH_AUDIENCE.WOMAN)}
                </>
              )}
              <Callout
                tone={CALLOUT_TONE.INFO}
                live={false}
                body={t("umrah.prepare.prohibitions.fidyah")}
              />
            </ScreenContent>
          </SkyOccluder>
        </SkyScrollView>
      </BelowFixedBar>
    </ScreenSky>
  );

  return <UmrahPrepareTopic>{content}</UmrahPrepareTopic>;
};

export default PrepareProhibitionsScreen;
