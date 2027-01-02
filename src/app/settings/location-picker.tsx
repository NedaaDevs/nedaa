import { useTranslation } from "react-i18next";
import type { ParseKeys } from "i18next";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import CityPicker from "@/components/location/CityPicker";
import CoordinateEntry from "@/components/location/CoordinateEntry";
import { PlaceHero } from "@/components/ui/place-hero";
import { ScreenContent } from "@/components/ui/screen-content";
import { ScreenHeader } from "@/components/ui/screen-header";
import { ScreenSky, SkyOccluder, SkyScrollView } from "@/components/ui/sky-background";
import { VStack } from "@/components/ui/vstack";
import { BACK_DESTINATION } from "@/constants/BackDestinations";
import {
  addPlaceRoute,
  CITY_PICKER_USE,
  CITY_PICKER_VIEW,
  LOCATION_PICKER,
  LOCATION_PICKER_PART,
  locationPickerRoute,
  type CityPickerView,
} from "@/constants/Location";
import { PLACE_HERO_TONE } from "@/constants/PlaceHero";
import { usePlaceHandOver } from "@/hooks/usePlaceHandOver";
import { useSavePlace } from "@/hooks/useSavePlace";

const TITLES: Record<CityPickerView, ParseKeys> = {
  [CITY_PICKER_VIEW.LIST]: "location.picker.title",
  [CITY_PICKER_VIEW.COORDINATES]: "location.coordinates.title",
};

type PickerParams = Partial<Record<(typeof LOCATION_PICKER)[keyof typeof LOCATION_PICKER], string>>;

/** The city list or coordinate entry; a chosen place goes back to Location,
 * or joins the saved places when opened to add one. */
const PickerContent = () => {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const params = useLocalSearchParams<PickerParams>();
  const saving = params[LOCATION_PICKER.useParam] === CITY_PICKER_USE.SAVE;
  const handOver = usePlaceHandOver();
  const save = useSavePlace();
  const pick = saving ? save : handOver;
  // Anything but coordinates opens the list.
  const view =
    params[LOCATION_PICKER.viewParam] === CITY_PICKER_VIEW.COORDINATES
      ? CITY_PICKER_VIEW.COORDINATES
      : CITY_PICKER_VIEW.LIST;

  // Pushed over the list, so back from coordinates returns to it.
  const openCoordinates = () =>
    router.push((saving ? addPlaceRoute : locationPickerRoute)(CITY_PICKER_VIEW.COORDINATES));

  return (
    // The sky runs under the status bar; the content pads itself clear of it.
    <SkyScrollView
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      automaticallyAdjustKeyboardInsets
      contentContainerStyle={{
        flexGrow: 1,
        paddingTop: insets.top,
        paddingBottom: insets.bottom,
      }}>
      <SkyOccluder column>
        <ScreenHeader
          title={t(saving && view === CITY_PICKER_VIEW.LIST ? "places.add" : TITLES[view])}
          back={{
            fallback: saving ? BACK_DESTINATION.PLACES : BACK_DESTINATION.SETTINGS_LOCATION,
          }}
        />
      </SkyOccluder>

      <SkyOccluder column>
        <ScreenContent paddingTop="$2" paddingBottom="$8">
          {view === CITY_PICKER_VIEW.LIST ? (
            <CityPicker onPick={pick} onEnterCoordinates={openCoordinates} adding={saving} />
          ) : (
            <VStack testID={LOCATION_PICKER_PART.COORDINATES} gap="$3">
              {/* A typed place is a chosen one, so it takes the city tint. */}
              <PlaceHero
                tone={PLACE_HERO_TONE.CITY}
                kicker={t("location.hero.coordinatesKicker")}
                title={t("location.hero.coordinatesTitle")}
                subtitle={t("location.hero.coordinatesNote")}
                terrain={null}
              />
              <CoordinateEntry
                onSave={pick}
                saveLabel={saving ? t("places.addShort") : undefined}
              />
            </VStack>
          )}
        </ScreenContent>
      </SkyOccluder>
    </SkyScrollView>
  );
};

const LocationPickerScreen = () => (
  <ScreenSky>
    <PickerContent />
  </ScreenSky>
);

export default LocationPickerScreen;
