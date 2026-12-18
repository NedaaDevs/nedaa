import { GEOCODE, PRAYER_TIMES } from "@/constants/ApiRoutes";
import { LOG_EVENT } from "@/constants/LogEvents";
import { API_FAILURE, API_ROUTE } from "@/constants/logEvents/placeAndTimes";
import type { apiGet as ApiGet, apiRouteOf as ApiRouteOf } from "@/services/api";

const mockRequest = jest.fn();
jest.mock("axios", () => ({ __esModule: true, default: { create: () => mockRequest } }));
jest.mock("expo-file-system", () => ({ File: jest.fn() }));
jest.mock("@/utils/userAgent", () => ({ getUserAgent: () => "test" }));
jest.mock("@/components/feedback/NetworkStatusBanner", () => ({
  NetworkStatusBanner: { showOffline: jest.fn(), showSlow: jest.fn(), showError: jest.fn() },
}));
jest.mock("@/utils/appLogger", () => ({ AppLogger: { create: jest.fn(), event: jest.fn() } }));

type Client = { apiGet: typeof ApiGet; apiRouteOf: typeof ApiRouteOf; event: jest.Mock };

/** A fresh client read with this API address, and the logger it writes to. */
const loadClient = (apiUrl: string): Client => {
  process.env.EXPO_PUBLIC_API_URL = apiUrl;
  let client = undefined as Client | undefined;
  jest.isolateModules(() => {
    /* eslint-disable @typescript-eslint/no-require-imports -- one registry */
    client = {
      apiGet: require("@/services/api").apiGet,
      apiRouteOf: require("@/services/api").apiRouteOf,
      event: require("@/utils/appLogger").AppLogger.event,
    };
    /* eslint-enable @typescript-eslint/no-require-imports */
  });
  if (!client) throw new Error("the API client did not load");
  return client;
};

const PLACE_QUERY = { lat: "21.4225", lng: "39.8262", city: "Makkah" };

beforeEach(() => mockRequest.mockReset());

describe("apiRouteOf", () => {
  it.each([
    [PRAYER_TIMES.GET_PRAYER_TIMES, API_ROUTE.PRAYER_TIMES],
    [PRAYER_TIMES.PROVIDERS, API_ROUTE.PROVIDERS],
    [GEOCODE.REVERSE, API_ROUTE.REVERSE_GEOCODE],
    ["/quran/manifest", API_ROUTE.QURAN_MANIFEST],
    ["/athkar/reciters", API_ROUTE.ATHKAR_RECITERS],
    ["/athkar/reciters/alafasy/manifest", API_ROUTE.ATHKAR_RECITER_MANIFEST],
    ["/locations/makkah", API_ROUTE.OTHER],
    ["constructor", API_ROUTE.OTHER],
  ])("names %s as %s", (path, route) => {
    expect(loadClient("https://api.test").apiRouteOf(path)).toBe(route);
  });
});

it("logs an answered request's route, status and time, and not its address", async () => {
  const { apiGet, event } = loadClient("https://api.test");
  mockRequest.mockResolvedValue({ status: 200, data: {} });

  await apiGet(PRAYER_TIMES.GET_PRAYER_TIMES, PLACE_QUERY);

  expect(event).toHaveBeenCalledTimes(1);
  expect(event).toHaveBeenCalledWith(LOG_EVENT.API_RESPONSE, {
    route: API_ROUTE.PRAYER_TIMES,
    status: 200,
    ms: expect.any(Number),
  });
  expect(JSON.stringify(event.mock.calls)).not.toMatch(/4225|8262|makkah|api\.test/i);
});

it.each([
  [{ code: "ERR_NETWORK", message: "Network Error" }, 0, API_FAILURE.NETWORK],
  [{ code: "ECONNABORTED", message: "timeout of 10000ms exceeded" }, 0, API_FAILURE.TIMEOUT],
  [
    { message: "Request failed", response: { status: 404, data: { error: "no city Makkah" } } },
    404,
    API_FAILURE.HTTP,
  ],
])("logs a failed request (%j) with its status and reason", async (failure, status, reason) => {
  const { apiGet, event } = loadClient("https://api.test");
  mockRequest.mockRejectedValue(failure);

  const response = await apiGet(GEOCODE.REVERSE, PLACE_QUERY, { quiet: true });

  expect(response.success).toBe(false);
  expect(event).toHaveBeenCalledWith(
    LOG_EVENT.API_FAILED,
    { route: API_ROUTE.REVERSE_GEOCODE, status, ms: expect.any(Number), reason },
    undefined
  );
});

it("passes an unknown failure's error for its type and code", async () => {
  const { apiGet, event } = loadClient("https://api.test");
  const failure = Object.assign(new Error("socket closed"), { code: "E_SOCKET" });
  mockRequest.mockRejectedValue(failure);

  await apiGet(PRAYER_TIMES.PROVIDERS, {}, { quiet: true });

  expect(event).toHaveBeenCalledWith(
    LOG_EVENT.API_FAILED,
    { route: API_ROUTE.PROVIDERS, status: 0, ms: expect.any(Number), reason: API_FAILURE.UNKNOWN },
    failure
  );
});

it("logs a missing API address once, with nothing sent", async () => {
  const { apiGet, event } = loadClient("");

  const response = await apiGet(PRAYER_TIMES.GET_PRAYER_TIMES, PLACE_QUERY);

  expect(response.success).toBe(false);
  expect(mockRequest).not.toHaveBeenCalled();
  expect(event).toHaveBeenCalledWith(LOG_EVENT.API_FAILED, {
    route: API_ROUTE.PRAYER_TIMES,
    status: 0,
    ms: 0,
    reason: API_FAILURE.NOT_CONFIGURED,
  });
});
