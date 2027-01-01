import { use, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { VersionLine } from "@/components/about/VersionLine";
import { SupportActions } from "@/components/settings/SupportActions";
import { SETTINGS_DEFAULT_PAGE, SETTINGS_ROWS } from "@/components/settings/settingsRows";
import { ListGroup } from "@/components/ui/list-group";
import { LIST_ROW_VARIANT, ListRow } from "@/components/ui/list-row";
import { ScreenContent } from "@/components/ui/screen-content";
import { ScreenHeader } from "@/components/ui/screen-header";
import { Section } from "@/components/ui/section";
import { SkyOccluder, SkyScrollView } from "@/components/ui/sky-background";
import { VStack } from "@/components/ui/vstack";
import { PanePairedContext } from "@/contexts/PaneWidthContext";
import { OpenBesideContext, useOpenDetail } from "@/hooks/useOpenDetail";
import { SECTION_KIND } from "@/constants/Section";
import { SETTINGS_LAYOUT, SETTINGS_SECTION, type SettingsRowId } from "@/constants/SettingsRoot";
import { useHaptic } from "@/hooks/useHaptic";
import { HAPTIC_FEEDBACK } from "@/constants/Haptics";
import { useTabBarInset } from "@/hooks/useTabBarInset";
import { isFossBuild } from "@/utils/androidVariant";

export type SettingsListProps = {
  hidden: Partial<Record<SettingsRowId, boolean>>;
  summaries: Partial<Record<SettingsRowId, string>>;
  notificationAction: { hint?: string; onPress: () => void };
};

export const SettingsList = ({ hidden, summaries, notificationAction }: SettingsListProps) => {
  const { t } = useTranslation();
  const beside = use(OpenBesideContext);
  const paired = use(PanePairedContext);
  const current = beside?.open.route ?? (paired ? SETTINGS_DEFAULT_PAGE.route : undefined);
  const open = useOpenDetail();
  const insets = useSafeAreaInsets();
  const tabBarInset = useTabBarInset();
  const selectionHaptic = useHaptic(HAPTIC_FEEDBACK.SELECTION);
  const rowOf = (id: SettingsRowId) => {
    const target = SETTINGS_ROWS[id];
    const { destination } = target;
    const selected =
      destination !== undefined &&
      (destination.route === current || target.pages?.some(({ route }) => route === current));
    const title = t(
      target.destination === undefined
        ? target.titleKey
        : (target.titleKey ?? target.destination.title)
    );
    return (
      <ListRow
        key={id}
        variant={LIST_ROW_VARIANT.GROUPED}
        icon={target.icon}
        tile
        title={title}
        status={summaries[id]}
        {...(destination
          ? {
              hint: t("a11y.opens", { name: title }),
              selected,
              onPress: async () => {
                if (selected && current === destination.route) return;
                await selectionHaptic();
                open(destination, {});
              },
            }
          : {
              hint: notificationAction.hint,
              onPress: async () => {
                await selectionHaptic();
                notificationAction.onPress();
              },
            })}
      />
    );
  };

  // The foss build's Share is a row among the rows, ruled like them.
  const supported = (rows: ReactNode[]) =>
    isFossBuild() ? (
      [<SupportActions key="support" />, ...rows]
    ) : (
      // One child, so the group draws no rule under the tiles.
      <VStack>
        <SupportActions />
        {rows}
      </VStack>
    );

  return (
    <SkyScrollView
      contentContainerStyle={{
        flexGrow: 1,
        paddingTop: insets.top,
        paddingBottom: Math.max(tabBarInset, insets.bottom),
      }}>
      <SkyOccluder column>
        <ScreenHeader title={t("settings.title")} back={beside ? undefined : true} />
      </SkyOccluder>

      <SkyOccluder column>
        <ScreenContent paddingTop="$2" paddingBottom="$8" gap="$section">
          {SETTINGS_LAYOUT.map(({ id, labelKey, rows }) => {
            const shown = rows.filter((row) => !hidden[row]);
            if (!shown.length) return null;
            return (
              <Section key={id} title={t(labelKey)} kind={SECTION_KIND.LABEL}>
                <ListGroup>
                  {id === SETTINGS_SECTION.NEDAA ? supported(shown.map(rowOf)) : shown.map(rowOf)}
                </ListGroup>
              </Section>
            );
          })}
          <VersionLine />
        </ScreenContent>
      </SkyOccluder>
    </SkyScrollView>
  );
};
