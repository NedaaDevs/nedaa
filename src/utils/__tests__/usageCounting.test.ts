// Plays and Mushaf downloads are counted only after the line about counting
// was shown.
import { MushafVersion } from "@/enums/quran";
import { usePreferencesStore } from "@/stores/preferences";
import { useQuranReaderStore } from "@/stores/quranReader";
import { fourStepSwitch, onboardingConstants } from "@/test-helpers/fourStepSwitch";

const API = "https://api.example";
const realDev = __DEV__;
const realApi = process.env.EXPO_PUBLIC_API_URL;
const realFetch = global.fetch;
const sent = jest.fn(() => Promise.resolve(new Response()));

// The services read the API address as they load, and dev builds never send.
const counters = () => {
  process.env.EXPO_PUBLIC_API_URL = API;
  let loaded: (() => void)[] = [];
  jest.isolateModules(() => {
    jest.doMock("@/constants/Onboarding", () => onboardingConstants);
    jest.doMock("@/stores/preferences", () => ({ usePreferencesStore }));
    jest.doMock("@/stores/quranReader", () => ({ useQuranReaderStore }));
    const { trackPlay } = jest.requireActual("@/services/quran-audio/playStats");
    const { trackDownload } = jest.requireActual("@/services/quran-download-stats");
    loaded = [() => trackPlay("reciter"), () => trackDownload(MushafVersion.V2)];
  });
  // Expo puts its own fetch in place as the services load.
  global.fetch = sent;
  return loaded;
};
const countAll = () => counters().forEach((count) => count());
const urls = () => jest.mocked<typeof fetch>(sent).mock.calls.map(([url]) => url);

beforeEach(() => {
  fourStepSwitch.on = true;
  Object.assign(global, { __DEV__: false });
  sent.mockClear();
  usePreferencesStore.setState({ shareUsageStats: true });
  useQuranReaderStore.setState({ usageNoteSeen: false });
});
afterEach(() => {
  Object.assign(global, { __DEV__: realDev, fetch: realFetch });
  process.env.EXPO_PUBLIC_API_URL = realApi;
});

it("counts no play and no download before the line was shown", () => {
  countAll();

  expect(sent).not.toHaveBeenCalled();
});

it("counts both once it was shown", () => {
  useQuranReaderStore.getState().seeUsageNote();
  countAll();

  expect(urls()).toEqual([`${API}/quran/plays`, `${API}/quran/downloads`]);
});

it("counts the same recitation played again after the line was shown", () => {
  const [play] = counters();
  play();
  useQuranReaderStore.getState().seeUsageNote();
  play();

  expect(urls()).toEqual([`${API}/quran/plays`]);
});

it("counts nothing for a person who turned counting off", () => {
  useQuranReaderStore.getState().seeUsageNote();
  usePreferencesStore.setState({ shareUsageStats: false });
  countAll();

  expect(sent).not.toHaveBeenCalled();
});

it("counts as before while the longer onboarding shows the line itself", () => {
  fourStepSwitch.on = false;
  countAll();

  expect(sent).toHaveBeenCalledTimes(2);
});
