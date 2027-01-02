import { useTranslation } from "react-i18next";

import { StatePanel } from "@/components/ui/state-panel";
import { TimelineSkeleton } from "@/components/ui/timeline";
import { useShownPlace } from "@/contexts/ShownPlaceContext";
import { useRetryPrayerTimes } from "@/hooks/useRetryPrayerTimes";
import { refreshSavedPlaces } from "@/services/savedPlaces";
import { selectTimesLoading, usePrayerTimesStore } from "@/stores/prayerTimes";
import { useSavedPlacesStore } from "@/stores/savedPlaces";

type StateProps = { loading: boolean; failed: boolean; onRetry: () => void };

const TimesState = ({ loading, failed, onRetry }: StateProps) => {
  const { t } = useTranslation();
  if (failed) {
    return (
      <StatePanel
        title={t("today.failed.title")}
        body={t("today.failed.body")}
        action={{ label: t("common.retry"), onPress: onRetry }}
      />
    );
  }
  return loading ? <TimelineSkeleton label={t("common.loading")} /> : null;
};

const OwnTimesState = () => {
  const today = usePrayerTimesStore((state) => state.todayTimings);
  const hasError = usePrayerTimesStore((state) => state.hasError);
  const isLoading = usePrayerTimesStore(selectTimesLoading);
  const retry = useRetryPrayerTimes();
  return <TimesState failed={!today && hasError} loading={!today && isLoading} onRetry={retry} />;
};

const PlaceTimesState = ({ placeId }: { placeId: string }) => {
  const times = useSavedPlacesStore((state) => state.times[placeId]);
  return (
    <TimesState
      failed={times?.failed ?? false}
      loading={!times}
      onRetry={() => void refreshSavedPlaces()}
    />
  );
};

/** Today before its times arrive: a placeholder, or a retry after a failure. */
export const PrayerTimesState = () => {
  const place = useShownPlace();
  return place ? <PlaceTimesState placeId={place.id} /> : <OwnTimesState />;
};
