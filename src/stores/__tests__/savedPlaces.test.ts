import { MAX_SAVED_PLACES } from "@/constants/Places";
import { PERSIST_STORE } from "@/constants/logEvents/persist";
import { useSavedPlacesStore } from "@/stores/savedPlaces";
import { memoryKv } from "@/test-helpers/memoryKvStore";
import { DUBAI_CITY, JEDDAH_CITY, MAKKAH_CITY } from "@/test-helpers/place";
import { savedPlaceOf } from "@/utils/places";

jest.mock(
  "expo-sqlite/kv-store",
  () => jest.requireActual("@/test-helpers/memoryKvStore").memoryKvStoreModule
);

const [dubai, jeddah, makkah] = [DUBAI_CITY, JEDDAH_CITY, MAKKAH_CITY].map(savedPlaceOf);
const store = () => useSavedPlacesStore.getState();
const ids = () => store().places.map(({ id }) => id);

beforeEach(() => useSavedPlacesStore.setState({ places: [], times: {}, shownId: null }));

it("keeps the order places were added in, and a place only once", () => {
  [dubai, jeddah, dubai].forEach((place) => expect(store().add(place)).toBe(true));
  expect(ids()).toEqual([dubai.id, jeddah.id]);
});

it("puts a removed place back where it was", () => {
  [dubai, jeddah, makkah].forEach((place) => store().add(place));
  store().remove(jeddah.id);
  store().add(jeddah, 1);
  expect(ids()).toEqual([dubai.id, jeddah.id, makkah.id]);
});

it("refuses a place past the most it holds", () => {
  for (let i = 0; i < MAX_SAVED_PLACES; i++) store().add({ ...dubai, id: `city-${i}` });
  expect(store().add(jeddah)).toBe(false);
  expect(store().places).toHaveLength(MAX_SAVED_PLACES);
});

it("shows the user's own place once the shown one is removed", () => {
  store().add(dubai);
  store().show(dubai.id);
  store().remove(dubai.id);
  expect(store().shownId).toBeNull();
});

it("drops times that land after their place was removed", () => {
  store().setTimes(dubai.id, { days: [], failed: false });
  expect(store().times).toEqual({});
});

it("saves the places alone, not their times or the shown one", async () => {
  store().add(dubai);
  store().setTimes(dubai.id, { days: [], failed: true });
  store().show(dubai.id);
  await Promise.resolve();
  const saved = JSON.parse(memoryKv.get(PERSIST_STORE.SAVED_PLACES) ?? "{}");
  expect(saved.state).toEqual({ places: [dubai] });
});
