import { Linking } from "react-native";
import { useTranslation } from "react-i18next";
import { useRouter } from "expo-router";
import type { ParseKeys } from "i18next";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  Building2,
  ChartNoAxesColumn,
  Globe,
  LocateFixed,
  MessageSquareText,
  Send,
  ShieldCheck,
  Smartphone,
  Tag,
} from "lucide-react-native";

import { UsageCounts } from "@/components/settings/UsageCounts";
import { SETTINGS_ROWS } from "@/components/settings/settingsRows";
import type { IconProps } from "@/components/ui/icon";
import { ListGroup } from "@/components/ui/list-group";
import { LIST_ROW_STYLE, LIST_ROW_VARIANT, ListRow } from "@/components/ui/list-row";
import { ScreenContent } from "@/components/ui/screen-content";
import { ScreenHeader } from "@/components/ui/screen-header";
import { Section } from "@/components/ui/section";
import { ScreenSky, SkyOccluder, SkyScrollView } from "@/components/ui/sky-background";
import { BACK_DESTINATION, type BackDestination } from "@/constants/BackDestinations";
import { PRAYER_TIME_PROVIDERS } from "@/constants/providers";
import { SECTION_KIND } from "@/constants/Section";
import { SETTINGS_ROW } from "@/constants/SettingsRoot";
import { useHaptic } from "@/hooks/useHaptic";
import { HAPTIC_FEEDBACK } from "@/constants/Haptics";
import { useDebugModeStore } from "@/stores/debugMode";
import { usePreferencesStore } from "@/stores/preferences";
import { AppLogger } from "@/utils/appLogger";

const log = AppLogger.create("app");

/** The counted things in the ink of a row's own text. */
const COUNTS_TYPE = {
  ...LIST_ROW_STYLE[LIST_ROW_VARIANT.GROUPED].status,
  color: "$muted",
} as const;

type PointProps = { icon: IconProps["as"]; titleKey: ParseKeys; bodyKey: ParseKeys };

/** One statement of fact: its heading, then the text in full. */
const Point = ({ icon, titleKey, bodyKey }: PointProps) => {
  const { t } = useTranslation();
  return (
    <ListRow
      variant={LIST_ROW_VARIANT.GROUPED}
      icon={icon}
      tile
      title={t(titleKey)}
      status={t(bodyKey)}
    />
  );
};

export default function PrivacyScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const selectionHaptic = useHaptic(HAPTIC_FEEDBACK.SELECTION);
  const shareUsageStats = usePreferencesStore((s) => s.shareUsageStats);
  const listsCounts = useDebugModeStore((s) => s.isEnabled);

  /** A row closing a group, leading to where its topic is controlled. */
  const linkRow = (destination: BackDestination, icon: IconProps["as"], status?: string) => (
    <ListRow
      variant={LIST_ROW_VARIANT.GROUPED}
      icon={icon}
      tile
      title={t(destination.title)}
      status={status}
      hint={t("a11y.opens", { name: t(destination.title) })}
      onPress={async () => {
        await selectionHaptic();
        router.push(destination.href);
      }}
    />
  );

  return (
    // The sky runs under the status bar; the content pads itself clear of it.
    <ScreenSky>
      <SkyScrollView
        contentContainerStyle={{
          flexGrow: 1,
          paddingTop: insets.top,
          paddingBottom: insets.bottom,
        }}>
        <SkyOccluder column>
          <ScreenHeader
            title={t("settings.privacy.title")}
            subtitle={t("settings.privacy.intro")}
            back={{ fallback: BACK_DESTINATION.SETTINGS_ABOUT }}
          />
        </SkyOccluder>

        <SkyOccluder column>
          <ScreenContent paddingTop="$2" paddingBottom="$8" gap="$section">
            <Section title={t("settings.privacy.leaves.title")} kind={SECTION_KIND.LABEL}>
              <ListGroup>
                <Point
                  icon={LocateFixed}
                  titleKey="settings.privacy.location.title"
                  bodyKey="settings.privacy.location.body"
                />
                <ListRow
                  variant={LIST_ROW_VARIANT.GROUPED}
                  icon={Globe}
                  tile
                  title={t("settings.privacy.providerSite")}
                  linkLabel={t("settings.privacy.providerSite")}
                  hint={t("a11y.opensInBrowser")}
                  onPress={async () => {
                    await selectionHaptic();
                    await Linking.openURL(PRAYER_TIME_PROVIDERS.ALADHAN.website).catch((error) =>
                      log.e("Privacy", "Provider site failed to open", error)
                    );
                  }}
                />
                <Point
                  icon={Building2}
                  titleKey="settings.privacy.city.title"
                  bodyKey="settings.privacy.city.bodyFromList"
                />
                <Point
                  icon={Tag}
                  titleKey="settings.privacy.requests.title"
                  bodyKey="settings.privacy.requests.body"
                />
                {linkRow(
                  BACK_DESTINATION.SETTINGS_LOCATION,
                  SETTINGS_ROWS[SETTINGS_ROW.LOCATION].icon
                )}
              </ListGroup>
            </Section>

            <Section title={t("settings.privacy.stays.title")} kind={SECTION_KIND.LABEL}>
              <ListGroup>
                <Point
                  icon={Smartphone}
                  titleKey="settings.privacy.records.title"
                  bodyKey="settings.privacy.stays.body"
                />
              </ListGroup>
            </Section>

            <Section title={t("settings.privacy.share.title")} kind={SECTION_KIND.LABEL}>
              <ListGroup>
                <Point
                  icon={Send}
                  titleKey="settings.privacy.reports.title"
                  bodyKey="settings.privacy.share.body"
                />
                {linkRow(BACK_DESTINATION.SETTINGS_FEEDBACK, MessageSquareText)}
              </ListGroup>
            </Section>

            <Section title={t("settings.privacy.usage.title")} kind={SECTION_KIND.LABEL}>
              <ListGroup>
                <ListRow
                  variant={LIST_ROW_VARIANT.GROUPED}
                  icon={ChartNoAxesColumn}
                  tile
                  title={t("settings.privacy.counts.title")}
                  status={listsCounts ? undefined : t("settings.privacy.usage.body")}
                  body={listsCounts ? <UsageCounts type={COUNTS_TYPE} /> : null}
                />
                {linkRow(
                  BACK_DESTINATION.SETTINGS_PREFERENCES,
                  SETTINGS_ROWS[SETTINGS_ROW.PREFERENCES].icon,
                  t(shareUsageStats ? "settings.privacy.usage.on" : "settings.privacy.usage.off")
                )}
              </ListGroup>
            </Section>

            <Section title={t("settings.privacy.never.title")} kind={SECTION_KIND.LABEL}>
              <ListGroup>
                <Point
                  icon={ShieldCheck}
                  titleKey="settings.privacy.ads.title"
                  bodyKey="settings.privacy.never.body"
                />
              </ListGroup>
            </Section>
          </ScreenContent>
        </SkyOccluder>
      </SkyScrollView>
    </ScreenSky>
  );
}
