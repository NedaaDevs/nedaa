import {
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useTranslation } from "react-i18next";
import { LocateFixed, MapPin, MapPinOff } from "lucide-react-native";

import { LocationFailureOffer } from "@/components/location/LocationFailureOffer";
import { StepCityPicker } from "@/components/onboarding/flow/CityChoice";
import { OnboardingCard } from "@/components/onboarding/flow/OnboardingCard";
import { StepBody } from "@/components/onboarding/flow/StepBody";
import { StepHeading } from "@/components/onboarding/flow/StepHeading";
import type { StepPrimary, StepProps } from "@/components/onboarding/flow/types";
import { useBusyRequest } from "@/components/onboarding/flow/useBusyRequest";
import { useStepBack } from "@/components/onboarding/flow/useStepBack";
import { useStepPrimary } from "@/components/onboarding/flow/useStepPrimary";
import { useViewFocus } from "@/hooks/useViewFocus";
import { Button } from "@/components/ui/button";
import { ChoiceGroup, ChoiceRow } from "@/components/ui/choice-row";
import { HStack } from "@/components/ui/hstack";
import type { IconProps } from "@/components/ui/icon";
import { ICON_TILE_TONE, IconTile, type IconTileTone } from "@/components/ui/icon-tile";
import { SpokenStatus } from "@/components/ui/live-region";
import { ScreenContent } from "@/components/ui/screen-content";
import { SkyOccluder } from "@/components/ui/sky-background";
import { Text } from "@/components/ui/text";
import { VStack } from "@/components/ui/vstack";
import {
  CITY_PICKER_VIEW,
  LOCATION_FAILURE,
  type CityPickerView,
  type LocationFailure,
} from "@/constants/Location";
import {
  CITY_VIEW,
  FETCH_ATTEMPT_TIMEOUT_MS,
  FETCH_RETRY_MS,
  LOCATION_CHOICE,
  LOCATION_STEP_VIEW,
  ONBOARDING_PART,
  type CityView,
  type LocationChoice,
  type LocationStepView,
} from "@/constants/Onboarding";
import { LocationMode } from "@/enums/location";
import { useHaptic } from "@/hooks/useHaptic";
import { HAPTIC_FEEDBACK } from "@/constants/Haptics";
import { useLocationPermission } from "@/hooks/useLocationPermission";
import { useNewestPlace, usePlace } from "@/hooks/usePlace";
import { useTodayStored } from "@/hooks/useTodayStored";
import { initDatabases } from "@/services/databases";
import { useLocationStore } from "@/stores/location";
import { FINDING_CITY } from "@/stores/locationUpdate";
import { usePrayerTimesStore } from "@/stores/prayerTimes";
import { AppLogger } from "@/utils/appLogger";
import { errorText } from "@/utils/errorText";
import { LOCATION_REQUEST_TIMEOUT_EXTENDED } from "@/utils/location";
import { createAsyncLock } from "@/utils/asyncLock";
import { todayStored } from "@/utils/timesPlace";
import { wait } from "@/utils/wait";
import { withDeadline } from "@/utils/withTimeout";

/** Automatic location or a city; the city picker opens in place. */
export const LocationStep = ({
  onNext,
  setSession,
  setPrimary,
  setPrimaryHidden,
  setBack,
  setBusy,
  dropTriedCity,
  headingRef,
  onHeadingLayout,
  focusHeading,
  progress,
}: StepProps) => {
  const { t } = useTranslation();
  const hapticSelection = useHaptic(HAPTIC_FEEDBACK.SELECTION);
  const [choice, setChoice] = useState<LocationChoice>(LOCATION_CHOICE.AUTOMATIC);
  const [view, setView] = useState<LocationStepView>(LOCATION_STEP_VIEW.CHOICE);
  useViewFocus(view, focusHeading);

  const choose = (next: LocationChoice) => {
    hapticSelection();
    setChoice(next);
  };
  const cityDone = () => {
    setSession({ locationChoice: LOCATION_CHOICE.CITY });
    onNext();
  };
  const proceed = () => {
    if (choice === LOCATION_CHOICE.CITY) {
      setView(LOCATION_STEP_VIEW.PICKER);
      return;
    }
    // A city tried and left gives way to the device's own place.
    dropTriedCity();
    setSession({ locationChoice: LOCATION_CHOICE.AUTOMATIC });
    onNext();
  };

  useStepPrimary(
    setPrimary,
    view === LOCATION_STEP_VIEW.CHOICE
      ? { label: t("onboarding.continue"), onPress: proceed }
      : null
  );

  if (view === LOCATION_STEP_VIEW.PICKER) {
    return (
      <StepCityPicker
        headingRef={headingRef}
        onHeadingLayout={onHeadingLayout}
        focusHeading={focusHeading}
        progress={progress}
        setBack={setBack}
        setBusy={setBusy}
        setPrimaryHidden={setPrimaryHidden}
        onDone={cityDone}
        onClose={() => setView(LOCATION_STEP_VIEW.CHOICE)}
      />
    );
  }

  return (
    <StepBody>
      <StepHeading
        headingRef={headingRef}
        onHeadingLayout={onHeadingLayout}
        progress={progress}
        title={t("onboarding.location.question")}
        body={t("onboarding.location.body")}
      />
      <SkyOccluder>
        <ChoiceGroup label={t("onboarding.location.question")}>
          <ChoiceRow
            title={t("onboarding.location.automatic")}
            subtitle={t("onboarding.location.automaticNote")}
            selected={choice === LOCATION_CHOICE.AUTOMATIC}
            onPress={() => choose(LOCATION_CHOICE.AUTOMATIC)}
          />
          <ChoiceRow
            testID={ONBOARDING_PART.LOCATION_CITY}
            title={t("onboarding.location.city")}
            subtitle={t("onboarding.location.cityNote")}
            selected={choice === LOCATION_CHOICE.CITY}
            onPress={() => choose(LOCATION_CHOICE.CITY)}
          />
        </ChoiceGroup>
      </SkyOccluder>
    </StepBody>
  );
};

const log = AppLogger.create("prayertimes");

/** How a search ended; a null failure is the times', after a good read. */
type Search = { found: true } | { found: false; failure: LocationFailure | null };

/** Whether a city picked by hand stands, so the phone's place would replace it. */
const cityChosen = () => useLocationStore.getState().locationMode === LocationMode.MANUAL;

/** Puts back the place the stored times are for; false when none is kept. */
const restoreStoredPlace = () => useLocationStore.getState().restorePreviousPlace();

// A deadline ends a try, not its load: the next load starts once the one
// before it has ended, so two never write the times at once.
const loadLock = createAsyncLock();

/** Reloads days left split between two places; true once none is split. */
const repairSplitTimes = async (): Promise<boolean> => {
  if (!usePrayerTimesStore.getState().timesSplit) return true;
  await loadLock(() => usePrayerTimesStore.getState().loadPrayerTimesAtCurrentPlace()).catch(
    (error) => log.w("Onboarding", `times reload failed: ${errorText(error)}`)
  );
  return !usePrayerTimesStore.getState().timesSplit;
};

/** Whether the place the search wrote has its own day stored. */
const newPlaceStored = () => todayStored() && useLocationStore.getState().previousPlace === null;

/** Reads the phone's place into the store; true when it replaced a chosen city. */
const readPlace = async (live: () => boolean): Promise<boolean> => {
  const { initializeLocation, adoptDeviceLocation } = useLocationStore.getState();
  if (!cityChosen()) {
    await initializeLocation(live);
    return false;
  }
  // The read comes first, so a failed one leaves the chosen city.
  await adoptDeviceLocation(live);
  return !cityChosen();
};

/** One try of at most `ms`: the phone's place, then its times. */
const trySearch = async (live: () => boolean, ms: number): Promise<Search> => {
  let failure: LocationFailure | null = null;
  const search = async (inTime: () => boolean) => {
    const wanted = () => live() && inTime();
    const stopIfLeft = () => {
      if (!wanted()) throw new Error("nobody waits for this search");
    };
    await initDatabases();
    stopIfLeft();
    // Stands when the deadline passes with the read still out.
    failure = LOCATION_FAILURE.TIMEOUT;
    const replaced = await readPlace(wanted).catch((error: unknown) => {
      // The store has just written why this read failed; null is the naming.
      failure = useLocationStore.getState().locationDetails.error;
      throw error;
    });
    failure = null;
    await loadLock(async () => {
      // A place already replaced still needs its own times.
      if (!replaced) stopIfLeft();
      await usePrayerTimesStore.getState().loadPrayerTimesAtCurrentPlace(true);
    });
    // The day of the place before stays stored until the new one's lands.
    if (!newPlaceStored()) throw new Error("no day stored for the place found");
  };
  try {
    await withDeadline(search, ms, `no answer within ${ms}ms`);
    return { found: true };
  } catch (error) {
    if (live()) log.w("Onboarding", `city search failed: ${errorText(error)}`);
    return { found: false, failure };
  }
};

/** A search: one try, then one silent retry while someone still waits. */
const searchCity = async (live: () => boolean): Promise<Search> => {
  // The read over a chosen city runs longer; its try outlasts it, so no
  // second read starts beside the first.
  const longRead = cityChosen();
  const ms = FETCH_ATTEMPT_TIMEOUT_MS + (longRead ? LOCATION_REQUEST_TIMEOUT_EXTENDED : 0);
  const first = await trySearch(live, ms);
  if (first.found) return first;
  // A long read that ran out has waited enough for both tries.
  if (longRead && first.failure === LOCATION_FAILURE.TIMEOUT) return first;
  await wait(FETCH_RETRY_MS);
  return live() ? trySearch(live, ms) : first;
};

type NoteProps = { icon: IconProps["as"]; tone?: IconTileTone; text: string };

/** A line with its glyph, as each card of the City step opens. */
const Note = ({ icon, tone, text }: NoteProps) => (
  <HStack gap="$3" alignItems="flex-start">
    <IconTile icon={icon} tone={tone} />
    <Text flex={1} size="sm" color="$fg">
      {text}
    </Text>
  </HStack>
);

/** Takes the frame's primary off the bar for as long as `hidden` holds. */
const useHiddenPrimary = (setPrimaryHidden: StepProps["setPrimaryHidden"], hidden: boolean) => {
  const hide = useEffectEvent((next: boolean) => setPrimaryHidden(next));
  useLayoutEffect(() => {
    if (!hidden) return;
    hide(true);
    return () => hide(false);
  }, [hidden]);
};

type FailedProps = Pick<
  StepProps,
  "headingRef" | "onHeadingLayout" | "progress" | "setBack" | "setPrimaryHidden"
> & {
  failure: LocationFailure | null;
  /** The city a good read found, when only its times failed. */
  city: string | undefined;
  onRetry: () => void;
  onPick: (view: CityPickerView) => void;
  onClose: () => void;
};

/** A failed search: what went wrong, and every way on; Back leaves it. */
const SearchFailed = ({
  headingRef,
  onHeadingLayout,
  progress,
  setBack,
  setPrimaryHidden,
  failure,
  city,
  onRetry,
  onPick,
  onClose,
}: FailedProps) => {
  const { t } = useTranslation();
  useStepBack(setBack, onClose);
  // The offer draws its own Retry: the frame's primary steps aside.
  useHiddenPrimary(setPrimaryHidden, true);
  return (
    <StepBody>
      <StepHeading
        headingRef={headingRef}
        onHeadingLayout={onHeadingLayout}
        progress={progress}
        title={t("onboarding.fetch.errorTitle")}
        body={t("onboarding.fetch.errorCard")}
      />
      <SkyOccluder>
        <LocationFailureOffer
          failure={failure}
          city={city}
          onRetry={onRetry}
          onChooseCity={() => onPick(CITY_PICKER_VIEW.LIST)}
          onEnterCoordinates={() => onPick(CITY_PICKER_VIEW.COORDINATES)}
        />
      </SkyOccluder>
    </StepBody>
  );
};

type FindAgainProps = {
  /** Its search is running: the button waits in place, with reader focus on it. */
  busy: boolean;
  onPress: () => void;
};

/** Puts the phone's own place in a hand-picked city's stead. */
const FindAgain = ({ busy, onPress }: FindAgainProps) => {
  const { t } = useTranslation();
  const manual = useLocationStore((state) => state.locationMode === LocationMode.MANUAL);
  // The store lets go of the chosen city before the search ends.
  return manual || busy ? (
    <Button
      intent="outline"
      onPress={onPress}
      disabled={busy}
      accessibilityRole="button"
      accessibilityState={{ busy }}
      accessibilityLabel={t("onboarding.city.find")}
      accessibilityHint={t("a11y.onboarding.findCityHint")}>
      <Button.Text>{t("onboarding.city.find")}</Button.Text>
    </Button>
  ) : null;
};

/** Finds the city from the phone, or takes one from the list, in one step. */
export const CityStep = ({
  onNext,
  leaving,
  setPrimary,
  setPrimaryHidden,
  setBack,
  setBusy,
  dropTriedCity,
  headingRef,
  onHeadingLayout,
  focusHeading,
  progress,
}: StepProps) => {
  const { t } = useTranslation();
  const [view, setView] = useState<CityView>(CITY_VIEW.CHOICE);
  // The view the picker opened over, which its back returns to.
  const [pickedFrom, setPickedFrom] = useState<CityView>(CITY_VIEW.CHOICE);
  const [pickerView, setPickerView] = useState<CityPickerView>(CITY_PICKER_VIEW.LIST);
  const [failure, setFailure] = useState<LocationFailure | null>(null);
  // Set by a "no" given here; Android can ask again until a second one.
  const [refused, setRefused] = useState(false);
  // Held through a search, so a card does not leave as the phone's answer lands.
  const [explained, setExplained] = useState(false);
  // The chosen city a search would replace, held so its card stays as drawn.
  const [replacing, setReplacing] = useState<string | undefined>();
  // The place put back still has days of the failed one: Continue waits on a reload.
  const [owed, setOwed] = useState(false);
  const { permission, ask } = useLocationPermission();
  const { request } = useBusyRequest(setBusy);
  const place = usePlace();
  // The place the search wrote, which a failure of its times names.
  const newest = useNewestPlace();
  const stored = useTodayStored();

  const finding = view === CITY_VIEW.FINDING;
  // Until the first check answers, nothing that rests on its answer is drawn.
  const known = permission !== null;
  const denied = known && !permission.granted;
  const blocked = denied && !permission.canAskAgain;
  const standing = stored ? place.name : undefined;
  const city = finding ? replacing : standing;
  // With no city set, a phone that will not ask leaves the list as the one way in.
  const listOnly = !finding && blocked && !city;
  const showDenied = listOnly || (!finding && denied && refused);
  const showWhy = finding ? explained : !city && denied && !blocked && !refused;

  // Each search, the picker and leaving bump it. A stale search takes no place
  // and moves no one; one already taken only gets its times.
  const generation = useRef(0);
  useEffect(
    () => () => {
      generation.current += 1;
    },
    [leaving]
  );

  // The frame is never held busy by a search: Back, Skip and the list stay open.
  const search = async () => {
    generation.current += 1;
    const mine = generation.current;
    const live = () => generation.current === mine;
    // As drawn when it starts: a retry after a yes has nothing to explain.
    setExplained(showWhy);
    setReplacing(cityChosen() ? standing : undefined);
    setView(CITY_VIEW.FINDING);
    const result = await searchCity(live);
    if (!live()) return;
    if (result.found) {
      setOwed(false);
      onNext();
      return;
    }
    setFailure(result.failure);
    setView(CITY_VIEW.FAILED);
  };
  const find = () => {
    // Answers at once, with no question, when the phone has said yes before.
    request(async () => {
      const asked = generation.current;
      const { granted } = await ask();
      // The step can go, or the list open, while the phone's question is up.
      setRefused(!granted);
      if (granted && generation.current === asked) void search();
    });
  };

  const openPicker = (initial: CityPickerView) => {
    generation.current += 1;
    setPickedFrom(view);
    setPickerView(initial);
    setView(CITY_VIEW.PICKER);
  };
  const chooseCity = () => openPicker(CITY_PICKER_VIEW.LIST);
  /** Reloads split days, held busy, then `next`; a failed reload is offered again. */
  const repair = (next: () => void) =>
    request(async () => {
      if (await repairSplitTimes()) {
        setOwed(false);
        next();
        return;
      }
      setOwed(true);
      setFailure(null);
      setView(CITY_VIEW.FAILED);
    });
  /**
   * A place whose times never came gives way to the place the stored times
   * are for, shown on `to`; `next` follows once its days are whole again.
   * False when no place is kept.
   */
  const putBack = (to: CityView, next: () => void) => {
    if (!restoreStoredPlace()) return false;
    setView(to);
    repair(next);
    return true;
  };
  const toChoice = () => setView(CITY_VIEW.CHOICE);
  const closePicker = () => {
    const back = () => (pickedFrom === CITY_VIEW.FINDING ? void search() : setView(pickedFrom));
    if (putBack(pickedFrom === CITY_VIEW.FINDING ? CITY_VIEW.CHOICE : pickedFrom, back)) return;
    // With no place kept and none stored, the phone's own place stands.
    if (!todayStored()) dropTriedCity();
    back();
  };
  // Back from a failed replacement shows the city it would have replaced.
  const leaveFailure = () => {
    if (owed || !putBack(CITY_VIEW.CHOICE, toChoice)) toChoice();
  };

  // A search waits on the choice's own screen, so focus stays on its button.
  const onChoice = finding || view === CITY_VIEW.CHOICE;
  useViewFocus(onChoice ? CITY_VIEW.CHOICE : view, focusHeading);
  // Null until the phone's answer is known: the flow focuses the arrival.
  const settled = listOnly ? CITY_VIEW.DENIED : CITY_VIEW.CHOICE;
  useViewFocus(onChoice && known ? settled : null, focusHeading);

  let main: StepPrimary = { label: t("onboarding.city.find"), onPress: find };
  if (listOnly) main = { label: t("onboarding.location.city"), onPress: chooseCity };
  if (finding) main = { label: t(FINDING_CITY), onPress: () => {}, busy: true };
  // Continue keeps the city once its days are whole; until then it reloads them.
  const reloading = view === CITY_VIEW.CHOICE && !!city && owed;
  if (reloading) main = { label: t("onboarding.continue"), onPress: () => repair(onNext) };
  // The other views hide it; with a city set, the frame's Continue keeps the city.
  const choosing = view === CITY_VIEW.CHOICE && !city;
  useStepPrimary(setPrimary, finding || choosing || reloading ? main : null);
  useHiddenPrimary(setPrimaryHidden, choosing && !known);

  const deniedLine = t("onboarding.city.denied");
  // Held while the list is open, so closing it says nothing again.
  let status: string | null = null;
  if (refused && showDenied) status = deniedLine;
  if (finding) status = t(FINDING_CITY);

  const heading = { headingRef, onHeadingLayout, progress };
  let content: ReactNode;
  if (view === CITY_VIEW.PICKER) {
    content = (
      <StepCityPicker
        {...heading}
        focusHeading={focusHeading}
        setBack={setBack}
        setBusy={setBusy}
        setPrimaryHidden={setPrimaryHidden}
        onDone={onNext}
        onClose={closePicker}
        initialView={pickerView}
      />
    );
  } else if (view === CITY_VIEW.FAILED) {
    content = (
      <SearchFailed
        {...heading}
        setBack={setBack}
        setPrimaryHidden={setPrimaryHidden}
        failure={failure}
        city={newest.city}
        onRetry={owed ? () => repair(toChoice) : () => void search()}
        onPick={openPicker}
        onClose={leaveFailure}
      />
    );
  } else {
    content = (
      <>
        <StepBody>
          <StepHeading
            {...heading}
            title={t("onboarding.location.question")}
            body={known && !city && !listOnly ? t("onboarding.city.body") : undefined}
          />
          {city ? (
            <SkyOccluder>
              <OnboardingCard gap="$3">
                <HStack gap="$3" alignItems="center">
                  <IconTile icon={MapPin} />
                  <Text flex={1} size="lg" bold color="$fg">
                    {city}
                  </Text>
                </HStack>
                {known && !blocked ? <FindAgain busy={finding} onPress={find} /> : null}
              </OnboardingCard>
            </SkyOccluder>
          ) : null}
          {showDenied ? (
            <SkyOccluder>
              <OnboardingCard>
                <Note icon={MapPinOff} tone={ICON_TILE_TONE.MUTED} text={deniedLine} />
              </OnboardingCard>
            </SkyOccluder>
          ) : null}
          {showWhy ? (
            <SkyOccluder>
              <OnboardingCard>
                <Note icon={LocateFixed} text={t("onboarding.city.why")} />
              </OnboardingCard>
            </SkyOccluder>
          ) : null}
        </StepBody>
        {/* Under the scroll, so large text never carries it off the screen. */}
        {listOnly ? null : (
          <ScreenContent paddingTop="$2">
            <Button
              intent="outline"
              size="lg"
              testID={ONBOARDING_PART.CHOOSE_CITY}
              onPress={chooseCity}
              accessibilityRole="button"
              accessibilityLabel={t("onboarding.location.city")}>
              <Button.Text>{t("onboarding.location.city")}</Button.Text>
            </Button>
          </ScreenContent>
        )}
      </>
    );
  }
  return (
    <VStack flex={1}>
      {content}
      <SpokenStatus message={status} queue />
    </VStack>
  );
};
