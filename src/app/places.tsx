import { useTranslation } from "react-i18next";
import { useRouter } from "expo-router";
import { Plus } from "lucide-react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { PlaceCard } from "@/components/places/PlaceCard";
import { Button } from "@/components/ui/button";
import { ScreenContent } from "@/components/ui/screen-content";
import { ScreenHeader } from "@/components/ui/screen-header";
import { ScreenSky, SkyOccluder, SkyScrollView } from "@/components/ui/sky-background";
import { BACK_DESTINATION } from "@/constants/BackDestinations";
import { addPlaceRoute } from "@/constants/Location";
import { PLACES_PART } from "@/constants/Places";
import { useRemovePlace } from "@/hooks/useRemovePlace";
import { useSavedPlacesStore } from "@/stores/savedPlaces";

/** Every place at once: the user's own, then the ones they added. */
const PlacesContent = () => {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const places = useSavedPlacesStore((state) => state.places);
  const show = useSavedPlacesStore((state) => state.show);
  const remove = useRemovePlace();
  const empty = places.length === 0;

  const open = (id: string | null) => {
    show(id);
    router.dismissTo(BACK_DESTINATION.HOME.href);
  };
  const add = () => router.push(addPlaceRoute());

  return (
    // The sky runs under the status bar; the content pads itself clear of it.
    <SkyScrollView
      contentContainerStyle={{
        flexGrow: 1,
        paddingTop: insets.top,
        paddingBottom: insets.bottom,
      }}>
      <SkyOccluder column>
        <ScreenHeader
          title={t("places.title")}
          back={{ fallback: BACK_DESTINATION.HOME }}
          actions={
            empty
              ? undefined
              : [
                  {
                    icon: Plus,
                    text: t("places.addShort"),
                    label: t("places.add"),
                    onPress: add,
                  },
                ]
          }
        />
      </SkyOccluder>
      <SkyOccluder column>
        <ScreenContent paddingTop="$2" paddingBottom="$8" gap="$2.5">
          <PlaceCard place={null} onPress={() => open(null)} />
          {places.map((place) => (
            <PlaceCard
              key={place.id}
              place={place}
              onPress={() => open(place.id)}
              onRemove={() => remove(place)}
            />
          ))}
          {empty ? (
            <Button testID={PLACES_PART.ADD} accessibilityLabel={t("places.add")} onPress={add}>
              <Button.Icon as={Plus} />
              <Button.Text>{t("places.add")}</Button.Text>
            </Button>
          ) : null}
          <Button
            testID={PLACES_PART.CHANGE_OWN}
            intent="link"
            tone="accent"
            accessibilityLabel={t("places.changeOwn")}
            onPress={() => router.push(BACK_DESTINATION.SETTINGS_LOCATION.href)}>
            <Button.Text>{t("places.changeOwn")}</Button.Text>
          </Button>
        </ScreenContent>
      </SkyOccluder>
    </SkyScrollView>
  );
};

const PlacesScreen = () => (
  <ScreenSky>
    <PlacesContent />
  </ScreenSky>
);

export default PlacesScreen;
