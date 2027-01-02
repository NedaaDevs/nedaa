// First, before expo-router's testing library: that library re-mocks Reanimated
// as it loads, and the screen must bind to the mock below, not to its empty one.
import PlacesScreen from "@/app/places";
import { act, fireEvent, userEvent, within } from "@testing-library/react-native";
import { renderRouter, screen } from "expo-router/testing-library";

import { MessageToast } from "@/components/feedback/MessageToast";
import { A11Y_ACTION } from "@/constants/Accessibility";
import { BACK_DESTINATION } from "@/constants/BackDestinations";
import { PLACES_PART, placeCardId } from "@/constants/Places";
import { AppLocale, AppMode } from "@/enums/app";
import { LocationMode } from "@/enums/location";
import i18n from "@/localization/i18n";
import { refreshSavedPlaces } from "@/services/savedPlaces";
import { useAppStore } from "@/stores/app";
import { useLocationStore } from "@/stores/location";
import { usePrayerTimesStore } from "@/stores/prayerTimes";
import { useSavedPlacesStore } from "@/stores/savedPlaces";
import { controlProblems } from "@/test-helpers/controls";
import { UTC_DAY } from "@/test-helpers/prayerDay";
import { normalizeRoutePath } from "@/test-helpers/routeTree";
import { DUBAI_PLACE, keepPlaces } from "@/test-helpers/savedPlaces";
import { ThemeProvider } from "@/test-helpers/theme";
import { deviceTimeZone } from "@/utils/date";

jest.mock("react-native-reanimated", () => jest.requireActual("@/test-helpers/reanimatedMock"));
jest.mock("@/utils/date", () => ({
  ...jest.requireActual("@/utils/date"),
  deviceTimeZone: jest.fn(),
  HijriNative: {
    fromTimestamp: () => ({ year: 1448, month: 4, day: 12 }),
    addDays: (date: { day: number }, days: number) => ({ ...date, day: date.day + days }),
  },
}));
const mockUndo = jest.fn();
jest.mock("@/services/savedPlaces", () => ({
  refreshSavedPlaces: jest.fn(async () => {}),
  removePlace: (id: string) => {
    jest.requireActual("@/stores/savedPlaces").useSavedPlacesStore.getState().remove(id);
    return mockUndo;
  },
}));

const t = i18n.t.bind(i18n);
const hidden = { includeHiddenElements: true };
const DUBAI_CARD = placeCardId(DUBAI_PLACE.id);
/** What the row reads and acts on, around the card's own press. */
const dubaiRow = () => screen.getByLabelText(new RegExp(`^${DUBAI_PLACE.city.name}`));

const renderPlaces = () =>
  renderRouter(
    {
      [BACK_DESTINATION.HOME.route]: () => null,
      [BACK_DESTINATION.PLACES.route]: () => <PlacesScreen />,
      [BACK_DESTINATION.SETTINGS_LOCATION.route]: () => null,
      [BACK_DESTINATION.SETTINGS_LOCATION_PICKER.route]: () => null,
    },
    {
      initialUrl: BACK_DESTINATION.PLACES.href as string,
      wrapper: ({ children }) => <ThemeProvider>{children}</ThemeProvider>,
    }
  );
const user = () => userEvent.setup({ advanceTimers: jest.advanceTimersByTime });

beforeEach(async () => {
  jest.clearAllMocks();
  jest.mocked(deviceTimeZone).mockReturnValue("UTC");
  // 18:02 in Dubai; the next prayer there is at 18:05 UTC, 22:05 in Dubai.
  jest.useFakeTimers({ now: new Date("2026-09-23T14:02:00.000Z") });
  await act(() => i18n.changeLanguage(AppLocale.EN));
  useAppStore.setState({ mode: AppMode.LIGHT, locale: AppLocale.EN, hijriDaysOffset: 0 });
  useLocationStore.setState({
    locationMode: LocationMode.DEVICE,
    manualLocation: null,
    previousPlace: null,
    localizedLocation: { city: "Makkah", country: "Saudi Arabia" },
  });
  usePrayerTimesStore.setState({
    yesterdayTimings: null,
    todayTimings: UTC_DAY,
    tomorrowTimings: null,
  });
  keepPlaces(DUBAI_PLACE);
});
afterEach(() => jest.useRealTimers());

it("says each place's time, its next prayer, and when that is for the reader", async () => {
  await renderPlaces();

  const own = within(screen.getByTestId(PLACES_PART.OWN_CARD));
  expect(own.getByText("Makkah", hidden)).toBeTruthy();
  expect(own.getByText(t("places.here"), hidden)).toBeTruthy();

  const dubai = within(screen.getByTestId(DUBAI_CARD, hidden));
  const next = t("places.in", { prayer: t("prayerTimes.asr"), duration: "1 hour 18 minutes" });
  expect(dubai.getByText("Dubai", hidden)).toBeTruthy();
  expect(dubai.getByText("18:02", hidden)).toBeTruthy();
  expect(dubai.getByText(next, hidden)).toBeTruthy();
  expect(dubai.getByText(t("places.atYourTime", { time: "15:20" }), hidden)).toBeTruthy();
  expect(controlProblems()).toEqual([]);
});

it("opens a place on Today", async () => {
  const opened = await renderPlaces();
  await user().press(screen.getByTestId(DUBAI_CARD, hidden));

  expect(useSavedPlacesStore.getState().shownId).toBe(DUBAI_PLACE.id);
  expect(opened.getPathname()).toBe(normalizeRoutePath(BACK_DESTINATION.HOME.href));
});

it("opens a place from the screen reader's own press", async () => {
  await renderPlaces();
  await act(() =>
    fireEvent(dubaiRow(), "accessibilityAction", {
      nativeEvent: { actionName: A11Y_ACTION.ACTIVATE },
    })
  );
  expect(useSavedPlacesStore.getState().shownId).toBe(DUBAI_PLACE.id);
});

it("removes a place with an Undo", async () => {
  const shown = jest.spyOn(MessageToast, "showInfo").mockImplementation(() => {});
  await renderPlaces();
  await act(() =>
    fireEvent(dubaiRow(), "accessibilityAction", {
      nativeEvent: { actionName: A11Y_ACTION.REMOVE },
    })
  );

  expect(screen.queryByTestId(DUBAI_CARD, hidden)).toBeNull();
  expect(shown).toHaveBeenCalledWith(t("places.removed", { place: "Dubai" }), {
    action: { label: t("athkar.session.undo"), onPress: mockUndo },
  });
  shown.mockRestore();
});

it("asks for a place's times again after they failed", async () => {
  useSavedPlacesStore.setState({ times: { [DUBAI_PLACE.id]: { days: [], failed: true } } });
  const opened = await renderPlaces();

  expect(screen.getByText(t("places.failed"), hidden)).toBeTruthy();
  await user().press(screen.getByTestId(DUBAI_CARD, hidden));

  expect(refreshSavedPlaces).toHaveBeenCalledTimes(1);
  expect(opened.getPathname()).toBe(normalizeRoutePath(BACK_DESTINATION.PLACES.href));
});

it("holds a place's card while its times load", async () => {
  useSavedPlacesStore.setState({ times: {} });
  await renderPlaces();
  expect(screen.getByTestId(PLACES_PART.LOADING, hidden)).toBeTruthy();
});

it("offers the first city when none is saved", async () => {
  keepPlaces();
  const opened = await renderPlaces();
  await user().press(screen.getByTestId(PLACES_PART.ADD));
  expect(opened.getPathname()).toBe(
    normalizeRoutePath(BACK_DESTINATION.SETTINGS_LOCATION_PICKER.href)
  );
});

it("opens the user's own location settings", async () => {
  const opened = await renderPlaces();
  await user().press(screen.getByTestId(PLACES_PART.CHANGE_OWN));
  expect(opened.getPathname()).toBe(normalizeRoutePath(BACK_DESTINATION.SETTINGS_LOCATION.href));
});
