import { Platform } from "react-native";
import { ExpoInstallSourceModule, ExpoPlatformLocationModule } from "expo-foss-platform";
import { ExpoHmsLocationModule } from "expo-hms-location";

import { APP_RELEASES } from "@/constants/ApiRoutes";
import {
  F_DROID_CLIENTS,
  NO_RELEASE_CODE,
  UPDATE_CHECK_TIMEOUT_MS,
  UPDATE_RESULT,
} from "@/constants/UpdateCheck";
import { PlatformType } from "@/enums/app";
import { checkForUpdate, checkForUpdateIfDue } from "@/services/updateCheck";
import { useUpdateCheckStore } from "@/stores/updateCheck";
import { appVersion } from "@/utils/appVersion";
import { readOffline } from "@/utils/network";
import { ONE_DAY_MS } from "@/utils/phase";
import { shouldShowUpdate } from "@/utils/updateRules";

import { memoryKvFailure } from "@/test-helpers/memoryKvStore";
jest.mock(
  "expo-sqlite/kv-store",
  () => jest.requireActual("@/test-helpers/memoryKvStore").memoryKvStoreModule
);
jest.mock("expo-foss-platform", () => ({
  ExpoPlatformLocationModule: { isAvailable: true },
  ExpoInstallSourceModule: { installerPackageName: jest.fn(() => null) },
}));
jest.mock("expo-hms-location", () => ({ ExpoHmsLocationModule: { isAvailable: false } }));
jest.mock("@/utils/network", () => ({ readOffline: jest.fn() }));
jest.mock("@/utils/appVersion", () => ({ appVersion: jest.fn() }));
jest.mock("@/utils/appLogger", () => ({
  AppLogger: { create: () => ({ w: jest.fn() }) },
}));

const NOW = 100 * ONE_DAY_MS;
const PAGE = "https://github.com/nedaa-app/nedaa/releases/tag/v3.10.0";
const BODY = { version: "3.10.0", url: PAGE };
const API = "https://api.test/v3";
const savedApi = process.env.EXPO_PUBLIC_API_URL;
const LATEST = { version: "3.10.0", url: PAGE };

let request: jest.SpiedFunction<typeof fetch>;
const answer = (status: number, body: unknown = {}) =>
  request.mockResolvedValue({
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  } as Response);
const store = () => useUpdateCheckStore.getState();
const setBuild = (platformLocation: boolean, hmsLocation: boolean) => {
  Object.assign(ExpoPlatformLocationModule, { isAvailable: platformLocation });
  Object.assign(ExpoHmsLocationModule, { isAvailable: hmsLocation });
};

beforeEach(() => {
  jest.useFakeTimers({ now: NOW });
  process.env.EXPO_PUBLIC_API_URL = API;
  request = jest.spyOn(globalThis, "fetch");
  answer(200, BODY);
  useUpdateCheckStore.setState(useUpdateCheckStore.getInitialState(), true);
  jest.replaceProperty(Platform, "OS", PlatformType.ANDROID);
  setBuild(true, false);
  jest.mocked(ExpoInstallSourceModule.installerPackageName).mockReturnValue(null);
  jest.mocked(readOffline).mockResolvedValue(false);
  jest.mocked(appVersion).mockReturnValue("3.9.0");
});

afterEach(() => {
  if (savedApi === undefined) delete process.env.EXPO_PUBLIC_API_URL;
  else process.env.EXPO_PUBLIC_API_URL = savedApi;
  jest.restoreAllMocks();
  jest.useRealTimers();
});

describe("the request", () => {
  it("names the app and sends nothing about the phone or person", async () => {
    await checkForUpdate();

    expect(request).toHaveBeenCalledTimes(1);
    const [url, options] = request.mock.calls[0];
    expect(url).toBe(`${API}${APP_RELEASES.LATEST}`);
    expect(options).toEqual({
      headers: { Accept: "application/json", "User-Agent": "Nedaa" },
      credentials: "omit",
      signal: expect.any(AbortSignal),
    });
  });

  it("is shared by checks that overlap", async () => {
    const results = await Promise.all([checkForUpdateIfDue(), checkForUpdate()]);

    expect(request).toHaveBeenCalledTimes(1);
    expect(results[1]).toEqual({ kind: UPDATE_RESULT.AVAILABLE, release: LATEST });
  });

  it("gives up after its time", async () => {
    request.mockImplementation(
      (_url, options) =>
        new Promise((_resolve, reject) => {
          options?.signal?.addEventListener("abort", () => reject(new Error("aborted")));
        })
    );
    const check = checkForUpdate();
    await jest.advanceTimersByTimeAsync(UPDATE_CHECK_TIMEOUT_MS);

    expect(await check).toEqual({ kind: UPDATE_RESULT.FAILED });
  });
});

describe("what a check finds", () => {
  it("keeps a newer release", async () => {
    expect(await checkForUpdate()).toEqual({ kind: UPDATE_RESULT.AVAILABLE, release: LATEST });
    expect(store().latest).toEqual(LATEST);
    expect(store().lastCheckedAt).toBe(NOW);
  });

  it.each(["3.10.0", "3.11.0"])("is up to date on %s", async (installed) => {
    jest.mocked(appVersion).mockReturnValue(installed);
    expect(await checkForUpdate()).toEqual({ kind: UPDATE_RESULT.UP_TO_DATE });
  });

  it("is rate limited on 429", async () => {
    answer(429);
    expect(await checkForUpdate()).toEqual({ kind: UPDATE_RESULT.RATE_LIMITED });
    expect(store().lastCheckedAt).toBe(NOW);
  });

  it("asks nothing in a build with no server address", async () => {
    process.env.EXPO_PUBLIC_API_URL = "";
    expect(await checkForUpdate()).toEqual({ kind: UPDATE_RESULT.FAILED });
    expect(request).not.toHaveBeenCalled();
  });

  it.each([403, 500, 503])("has no result on %i, and keeps what it knew", async (status) => {
    store().noteLatest(LATEST);
    answer(status);
    expect(await checkForUpdate()).toEqual({ kind: UPDATE_RESULT.FAILED });
    expect(store().latest).toEqual(LATEST);
  });

  it("says that no release is out on 404", async () => {
    answer(404, { error: "No release", code: NO_RELEASE_CODE });
    expect(await checkForUpdate()).toEqual({ kind: UPDATE_RESULT.NO_RELEASE });
  });

  it("forgets a release the server has withdrawn", async () => {
    store().noteLatest(LATEST);
    answer(404, { error: "No release", code: NO_RELEASE_CODE });
    await checkForUpdate();
    expect(store().latest).toBeNull();
  });

  it("reads a 404 for a route the server does not have as a failure", async () => {
    answer(404, { error: "Route Not Found", code: 40400 });
    expect(await checkForUpdate()).toEqual({ kind: UPDATE_RESULT.FAILED });
  });

  it("ends as a failure when the check cannot be saved", async () => {
    memoryKvFailure.write = true;
    expect(await checkForUpdate()).toEqual({ kind: UPDATE_RESULT.FAILED });
    memoryKvFailure.write = false;
    expect(await checkForUpdate()).toEqual({ kind: UPDATE_RESULT.AVAILABLE, release: LATEST });
  });

  it("ends as a failure when the network state never answers", async () => {
    jest.mocked(readOffline).mockReturnValue(new Promise(() => {}));
    const result = checkForUpdate();
    await jest.advanceTimersByTimeAsync(UPDATE_CHECK_TIMEOUT_MS);
    expect(await result).toEqual({ kind: UPDATE_RESULT.FAILED });
    expect(request).not.toHaveBeenCalled();
  });

  it.each([
    ["a version with a suffix", { ...BODY, version: "3.10.0-rc.1" }],
    ["a page on another site", { ...BODY, url: "https://example.org/v3.10.0" }],
    ["another shape", []],
  ])("has no result for %s", async (_name, body) => {
    answer(200, body);
    expect(await checkForUpdate()).toEqual({ kind: UPDATE_RESULT.FAILED });
    expect(store().latest).toBeNull();
  });

  it("has no result when the installed version can't be read", async () => {
    jest.mocked(appVersion).mockReturnValue("?");
    expect(await checkForUpdate()).toEqual({ kind: UPDATE_RESULT.FAILED });
  });

  it("has no result when the request fails, and counts it as the day's check", async () => {
    request.mockRejectedValue(new TypeError("Network request failed"));
    expect(await checkForUpdate()).toEqual({ kind: UPDATE_RESULT.FAILED });
    expect(store().lastCheckedAt).toBe(NOW);
  });

  it("asks nothing while offline, and leaves the day's check unused", async () => {
    jest.mocked(readOffline).mockResolvedValue(true);
    expect(await checkForUpdate()).toEqual({ kind: UPDATE_RESULT.OFFLINE });
    expect(request).not.toHaveBeenCalled();
    expect(store().lastCheckedAt).toBeNull();
  });

  // The asked-for answer and the notice must never disagree about a version.
  it.each([
    ["3.9.0", "v3.10.0"],
    ["3.10.0", "v3.10.0"],
    ["3.10.0", "v3.9.0"],
    ["3.9.9", "v4.0.0"],
    ["3.0.1", "v3.0.2"],
  ])("agrees with the notice on %s against %s", async (installed, tag) => {
    jest.mocked(appVersion).mockReturnValue(installed);
    answer(200, { ...BODY, version: tag });
    const result = await checkForUpdate();
    const { latest, dismissedVersion, autoCheck } = store();

    expect(shouldShowUpdate({ installed, latest, dismissedVersion, autoCheck })).toBe(
      result?.kind === UPDATE_RESULT.AVAILABLE
    );
  });
});

describe("the automatic check", () => {
  it("runs once in a day", async () => {
    await checkForUpdateIfDue();
    jest.setSystemTime(NOW + ONE_DAY_MS - 1);
    await checkForUpdateIfDue();
    expect(request).toHaveBeenCalledTimes(1);

    jest.setSystemTime(NOW + ONE_DAY_MS);
    await checkForUpdateIfDue();
    expect(request).toHaveBeenCalledTimes(2);
  });

  it("does not run while it is turned off", async () => {
    store().setAutoCheck(false);
    await checkForUpdateIfDue();
    expect(request).not.toHaveBeenCalled();
  });

  it("does not hold back a check the person asks for", async () => {
    await checkForUpdateIfDue();
    await checkForUpdate();
    expect(request).toHaveBeenCalledTimes(2);
  });
});

describe("installs that never ask", () => {
  const expectNoRequest = async () => {
    expect(await checkForUpdate()).toBeNull();
    await checkForUpdateIfDue();
    expect(request).not.toHaveBeenCalled();
    expect(store().lastCheckedAt).toBeNull();
  };

  it("gms", async () => {
    setBuild(false, false);
    await expectNoRequest();
  });

  it("hms", async () => {
    setBuild(false, true);
    await expectNoRequest();
  });

  it("iOS", async () => {
    jest.replaceProperty(Platform, "OS", PlatformType.IOS);
    await expectNoRequest();
  });

  it.each(F_DROID_CLIENTS)("foss from %s", async (client) => {
    jest.mocked(ExpoInstallSourceModule.installerPackageName).mockReturnValue(client);
    await expectNoRequest();
  });
});
