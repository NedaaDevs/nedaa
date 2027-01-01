import { AUTO_UPDATE_CHECK_DEFAULT } from "@/constants/UpdateCheck";
import { PERSIST_STORE } from "@/constants/logEvents/persist";
import { useUpdateCheckStore } from "@/stores/updateCheck";
import { memoryKv, resetMemoryKv } from "@/test-helpers/memoryKvStore";

jest.mock(
  "expo-sqlite/kv-store",
  () => jest.requireActual("@/test-helpers/memoryKvStore").memoryKvStoreModule
);

const LATEST = {
  version: "3.1.0",
  url: "https://github.com/nedaa-app/nedaa/releases/tag/v3.1.0",
};
const store = () => useUpdateCheckStore.getState();
const save = (state: unknown) =>
  memoryKv.set(PERSIST_STORE.UPDATE_CHECK, JSON.stringify({ state, version: 0 }));
const savedFields = () => {
  const { autoCheck, lastCheckedAt, latest, dismissedVersion } = store();
  return { autoCheck, lastCheckedAt, latest, dismissedVersion };
};
const UNTOUCHED = {
  autoCheck: AUTO_UPDATE_CHECK_DEFAULT,
  lastCheckedAt: null,
  latest: null,
  dismissedVersion: null,
};

beforeEach(() => {
  resetMemoryKv();
  useUpdateCheckStore.setState(useUpdateCheckStore.getInitialState(), true);
});

it("starts on the default with nothing checked", () => expect(savedFields()).toEqual(UNTOUCHED));

it("reads every field back after a restart", async () => {
  store().setAutoCheck(false);
  store().noteChecked(5);
  store().noteLatest(LATEST);
  store().dismiss(LATEST.version);
  const written = memoryKv.get(PERSIST_STORE.UPDATE_CHECK)!;
  useUpdateCheckStore.setState(useUpdateCheckStore.getInitialState(), true);
  memoryKv.set(PERSIST_STORE.UPDATE_CHECK, written);

  await useUpdateCheckStore.persist.rehydrate();

  expect(savedFields()).toEqual({
    autoCheck: false,
    lastCheckedAt: 5,
    latest: LATEST,
    dismissedVersion: "3.1.0",
  });
});

it("keeps the defaults for fields a saved record lacks", async () => {
  save({ lastCheckedAt: 5 });
  await useUpdateCheckStore.persist.rehydrate();
  expect(savedFields()).toEqual({ ...UNTOUCHED, lastCheckedAt: 5 });
});

it.each([
  ["wrong types", { autoCheck: "no", lastCheckedAt: "5", latest: "3.1.0", dismissedVersion: 3 }],
  ["another site's page", { latest: { ...LATEST, url: "https://example.org" } }],
  ["an unreadable version", { latest: { ...LATEST, version: "new" }, dismissedVersion: "new" }],
  ["no record", null],
])("falls back to the defaults for %s", async (_name, state) => {
  save(state);
  await useUpdateCheckStore.persist.rehydrate();
  expect(savedFields()).toEqual(UNTOUCHED);
});
