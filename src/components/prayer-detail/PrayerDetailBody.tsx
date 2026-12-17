import { useTranslation } from "react-i18next";

import { AdjustmentRow } from "@/components/prayer-detail/AdjustmentRow";
import { AlarmDisclosure } from "@/components/prayer-detail/AlarmDisclosure";
import { PrayerAlerts } from "@/components/prayer-detail/PrayerAlerts";
import { PrayerDetailHero } from "@/components/prayer-detail/PrayerDetailHero";
import {
  SheetErrorState,
  SheetLoadingState,
  SheetUnavailableState,
} from "@/components/prayer-detail/SheetStates";
import { ActionsheetCloseButton } from "@/components/ui/actionsheet";
import { Section } from "@/components/ui/section";
import { VStack } from "@/components/ui/vstack";
import { PRAYER_DETAIL_STATE } from "@/constants/PrayerDetail";
import type { PrayerId } from "@/constants/Prayer";
import { SECTION_KIND } from "@/constants/Section";
import { useAlarmTypeFor } from "@/hooks/useAlarmTypeFor";
import { useCardDay } from "@/hooks/useCardDay";
import { useNotificationSettingsHydrated } from "@/hooks/useNotificationSettingsHydrated";
import { useRetryPrayerTimes } from "@/hooks/useRetryPrayerTimes";
import { selectTimesLoading, usePrayerTimesStore } from "@/stores/prayerTimes";
import { prayerDetailState } from "@/utils/prayerDetailState";

type Props = { prayerId: PrayerId; onClose: () => void };

/**
 * The prayer's sections, or the state that stands in for them: drawn in the
 * sheet on a compact window and beside the prayers on an expanded one.
 */
export const PrayerDetailBody = ({ prayerId, onClose }: Props) => {
  const { t } = useTranslation();
  const { day } = useCardDay();
  const isLoading = usePrayerTimesStore(selectTimesLoading);
  const hasError = usePrayerTimesStore((state) => state.hasError);
  const settingsHydrated = useNotificationSettingsHydrated();
  const alarmType = useAlarmTypeFor(prayerId);
  const state = prayerDetailState({ prayerId, day, isLoading, hasError, settingsHydrated });
  const retry = useRetryPrayerTimes();

  return (
    <VStack gap="$5">
      {/* Over the hero's end, first in reading order; the hero leaves it room. */}
      <ActionsheetCloseButton onPress={onClose} position="absolute" top={0} end={0} zIndex={1} />
      {state === PRAYER_DETAIL_STATE.READY ? (
        <>
          <PrayerDetailHero prayerId={prayerId} />
          <PrayerAlerts prayerId={prayerId} />
          {alarmType ? (
            <Section kind={SECTION_KIND.LABEL} title={t("prayerDetail.sections.alarms")}>
              <AlarmDisclosure type={alarmType} />
            </Section>
          ) : null}
          <Section kind={SECTION_KIND.LABEL} title={t("prayerDetail.sections.calculation")}>
            <AdjustmentRow prayerId={prayerId} />
          </Section>
        </>
      ) : state === PRAYER_DETAIL_STATE.LOADING ? (
        <SheetLoadingState prayerId={prayerId} />
      ) : state === PRAYER_DETAIL_STATE.UNAVAILABLE ? (
        <SheetUnavailableState prayerId={prayerId} onRetry={retry} />
      ) : (
        <SheetErrorState prayerId={prayerId} onRetry={retry} />
      )}
    </VStack>
  );
};
