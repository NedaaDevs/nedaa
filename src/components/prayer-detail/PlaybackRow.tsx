import { Platform } from "react-native";
import { useTranslation } from "react-i18next";
import { router } from "expo-router";

import { DetailPanel } from "@/components/prayer-detail/DetailPanel";
import { LIST_ROW_VARIANT, ListRow } from "@/components/ui/list-row";
import { Section } from "@/components/ui/section";
import { SECTION_KIND } from "@/constants/Section";
import { BACK_DESTINATION } from "@/constants/BackDestinations";
import { PlatformType } from "@/enums/app";
import { useNotificationStore } from "@/stores/notification";

const summaryKey = (athan: boolean, iqama: boolean) => {
  if (athan && iqama) return "prayerDetail.playback.summary.both";
  if (athan) return "prayerDetail.playback.summary.athan";
  if (iqama) return "prayerDetail.playback.summary.iqama";
  return "prayerDetail.playback.summary.off";
};

/** The full-playback setting all prayers share, under a title that says so. */
export const PlaybackRow = () => {
  const { t } = useTranslation();
  const athan = useNotificationStore((state) => state.fullAthanPlayback);
  const iqama = useNotificationStore((state) => state.fullIqamaPlayback);

  // Full playback is an Android foreground-service player; iOS has none.
  if (Platform.OS !== PlatformType.ANDROID) return null;

  const destination = BACK_DESTINATION.SETTINGS_ATHAN_PLAYBACK;

  return (
    <Section kind={SECTION_KIND.LABEL} title={t("prayerDetail.sections.allPrayers")}>
      <DetailPanel>
        <ListRow
          variant={LIST_ROW_VARIANT.PLAIN}
          title={t("prayerDetail.playback.title")}
          status={t(summaryKey(athan, iqama))}
          hint={t("a11y.prayerDetail.playback.hint", { name: t(destination.title) })}
          onPress={() => router.push(destination.href)}
        />
      </DetailPanel>
    </Section>
  );
};
