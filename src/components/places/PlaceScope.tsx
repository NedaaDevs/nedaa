import { use, type ReactNode } from "react";

import { BrightnessTheme } from "@/components/ui/brightness-theme";
import { DrawnModeContext } from "@/contexts/DrawnModeContext";
import { PhaseContext, usePhase } from "@/contexts/PhaseContext";
import { useAppScheme } from "@/contexts/SchemeContext";
import { ShownPlaceContext } from "@/contexts/ShownPlaceContext";
import { SampleDaysContext } from "@/hooks/useStoredDays";
import { useTodayClock } from "@/hooks/useTodayClock";
import { useAppStore } from "@/stores/app";
import { useSavedPlacesStore } from "@/stores/savedPlaces";
import type { SavedPlace } from "@/types/places";
import { isDarkMode } from "@/utils/appearance";
import { phaseAt } from "@/utils/phase";
import { daysAround, placeMode } from "@/utils/places";

type Props = {
  /** The place to draw; null for the user's own. */
  place: SavedPlace | null;
  /** Draws the user's own place by the same light as the saved ones beside it. */
  matched?: boolean;
  children: ReactNode;
};

/** Draws everything inside for one place: its days, its sky and its theme. */
export const PlaceScope = ({ place, matched = false, children }: Props) => {
  const now = useTodayClock();
  const mode = useAppStore((state) => state.mode);
  const scheme = useAppScheme();
  const ownDrawn = use(DrawnModeContext);
  const ownDays = use(SampleDaysContext);
  const ownPhase = usePhase();
  const times = useSavedPlacesStore((state) => (place ? state.times[place.id] : undefined));

  const days = place ? daysAround(times?.days ?? [], now, place.city.timezone) : ownDays;
  const phase = place && days ? phaseAt(now, days) : ownPhase;
  const drawn = place || matched ? placeMode(mode, scheme) : ownDrawn;

  // Every provider renders for the own place too, so a change of place remounts nothing.
  return (
    <ShownPlaceContext value={place}>
      <SampleDaysContext value={days}>
        <PhaseContext value={phase}>
          <DrawnModeContext value={drawn}>
            <BrightnessTheme dark={isDarkMode(drawn ?? mode, scheme, phase)}>
              {children}
            </BrightnessTheme>
          </DrawnModeContext>
        </PhaseContext>
      </SampleDaysContext>
    </ShownPlaceContext>
  );
};
