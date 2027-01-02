import { addDays } from "date-fns";

import { prayerTimesApi } from "@/api/prayerTimes.api";
import { sharedDb } from "@/services/db";
import { PlacesDB } from "@/services/places-db";
import { refreshSavedPlaces, removePlace, savePlace } from "@/services/savedPlaces";
import { syncWidgetPayloads } from "@/services/widgetPayloads";
import { useSavedPlacesStore } from "@/stores/savedPlaces";
import { DUBAI_CITY, JEDDAH_CITY } from "@/test-helpers/place";
import { RIYADH_DAY } from "@/test-helpers/prayerDay";
import type { PrayerTimesResponse } from "@/types/prayerTimes";
import { savedPlaceOf } from "@/utils/places";

jest.mock(
  "expo-sqlite/kv-store",
  () => jest.requireActual("@/test-helpers/memoryKvStore").memoryKvStoreModule
);
// The SQL runs on Node's SQLite.
jest.mock("expo-sqlite", () => jest.requireActual("@/test-helpers/nodeSqlite").nodeSqliteModule);
jest.mock("@/api/prayerTimes.api", () => ({ prayerTimesApi: { getForPlace: jest.fn() } }));
jest.mock("@/services/widgetPayloads", () => ({ syncWidgetPayloads: jest.fn(async () => {}) }));

const NOW = new Date("2027-01-02T03:00:00Z");
const getForPlace = jest.mocked(prayerTimesApi.getForPlace);
const syncWidgets = jest.mocked(syncWidgetPayloads);
const dubai = savedPlaceOf(DUBAI_CITY);
const jeddah = savedPlaceOf(JEDDAH_CITY);
const timesOf = (id: string) => useSavedPlacesStore.getState().times[id];

/** A year's answer holding the days from `from`, each with Riyadh's clock times. */
const answer = (from: Date, count: number, timezone: string): PrayerTimesResponse => ({
  timezone,
  coordinates: { lat: 0, lng: 0 },
  provider: "test",
  months: {
    "1": Array.from({ length: count }, (_, i) => ({
      date: String(addDays(from, i).getTime() / 1000),
      timings: { ...RIYADH_DAY.timings, ...RIYADH_DAY.otherTimings },
    })),
  },
});

const succeed = (from = new Date("2027-01-01T00:00:00Z"), count = 10) =>
  getForPlace.mockImplementation(async () => ({
    success: true,
    status: 200,
    data: answer(from, count, "Asia/Dubai"),
  }));
const fail = () => getForPlace.mockResolvedValue({ success: false, message: "offline" });

const settled = () => jest.advanceTimersByTimeAsync(0);

beforeEach(() => {
  jest.useFakeTimers({ now: NOW, doNotFake: ["nextTick", "setImmediate"] });
  jest.clearAllMocks();
  useSavedPlacesStore.setState({ places: [], times: {}, shownId: null });
});

afterEach(async () => {
  await settled();
  // A closed connection reopens as a new in-memory database.
  await sharedDb.close();
  jest.useRealTimers();
});

it("fetches an added city by its country's own method and hands it to the widgets", async () => {
  succeed();
  expect(savePlace(DUBAI_CITY)).toBe(true);
  await refreshSavedPlaces();

  expect(getForPlace).toHaveBeenCalledWith({
    lat: DUBAI_CITY.latitude,
    lng: DUBAI_CITY.longitude,
    year: 2027,
    month: 1,
  });
  expect(timesOf(dubai.id)).toMatchObject({ failed: false });
  expect(timesOf(dubai.id).days.map(({ date }) => date)).toEqual([
    20270101, 20270102, 20270103, 20270104, 20270105, 20270106,
  ]);
  expect(syncWidgets).toHaveBeenCalled();
});

it("reads stored days without asking the network again", async () => {
  succeed();
  savePlace(DUBAI_CITY);
  await refreshSavedPlaces();
  getForPlace.mockClear();
  syncWidgets.mockClear();

  await refreshSavedPlaces();
  expect(getForPlace).not.toHaveBeenCalled();
  expect(syncWidgets).not.toHaveBeenCalled();
});

it("keeps showing stored days when a later fetch fails", async () => {
  succeed(new Date("2027-01-01T00:00:00Z"), 3);
  savePlace(DUBAI_CITY);
  await refreshSavedPlaces();
  fail();

  await refreshSavedPlaces();
  expect(timesOf(dubai.id).failed).toBe(false);
  expect(timesOf(dubai.id).days).toHaveLength(3);
});

it("marks a place that has no times, and loads it on the next try", async () => {
  fail();
  savePlace(DUBAI_CITY);
  await refreshSavedPlaces();
  expect(timesOf(dubai.id)).toEqual({ days: [], failed: true });

  succeed();
  await refreshSavedPlaces();
  expect(timesOf(dubai.id).failed).toBe(false);
});

it("puts a removed place back without the network", async () => {
  succeed();
  savePlace(DUBAI_CITY);
  savePlace(JEDDAH_CITY);
  await refreshSavedPlaces();
  getForPlace.mockClear();

  const undo = removePlace(dubai.id);
  expect(useSavedPlacesStore.getState().places).toEqual([jeddah]);
  undo();
  await settled();
  await refreshSavedPlaces();
  expect(useSavedPlacesStore.getState().places).toEqual([dubai, jeddah]);
  expect(timesOf(dubai.id).days).not.toHaveLength(0);
  expect(getForPlace).not.toHaveBeenCalled();
});

it("deletes a removed place's days on the next refresh", async () => {
  succeed();
  savePlace(DUBAI_CITY);
  await refreshSavedPlaces();
  removePlace(dubai.id);
  await refreshSavedPlaces();
  await expect(PlacesDB.readDays(dubai.id, 20270101, 20271231)).resolves.toEqual([]);
});

it("lists the widgets' places in the app's order", async () => {
  const rows = [
    { id: "b", name: "Cairo", timezone: "Africa/Cairo" },
    { id: "a", name: "Dubai", timezone: "Asia/Dubai" },
  ];
  await PlacesDB.writeWidgetPlaces(rows);
  await expect(PlacesDB.readWidgetPlaces()).resolves.toEqual(rows);
});
