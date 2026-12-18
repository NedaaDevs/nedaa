import type { NetworkStatusBanner as Banner } from "@/components/feedback/NetworkStatusBanner";
import type { apiGet as ApiGet } from "@/services/api";

/** The server could not be reached. */
const NETWORK_FAILURE = { code: "ERR_NETWORK", message: "Network Error" };

const mockRequest = jest.fn(() => Promise.reject(NETWORK_FAILURE));
jest.mock("axios", () => ({ __esModule: true, default: { create: () => mockRequest } }));
jest.mock("expo-file-system", () => ({ File: jest.fn() }));
jest.mock("@/utils/userAgent", () => ({ getUserAgent: () => "test" }));
jest.mock("@/utils/appLogger", () => ({ AppLogger: { create: jest.fn(), event: jest.fn() } }));
jest.mock("@/components/feedback/NetworkStatusBanner", () => ({
  NetworkStatusBanner: { showOffline: jest.fn(), showSlow: jest.fn(), showError: jest.fn() },
}));

/** A fresh client with an API address, and the banner it reports to. */
const loadClient = () => {
  process.env.EXPO_PUBLIC_API_URL = "https://api.test";
  // Typed by assertion: an assignment inside the callback does not narrow it.
  let client = undefined as { apiGet: typeof ApiGet; banner: typeof Banner } | undefined;
  jest.isolateModules(() => {
    /* eslint-disable @typescript-eslint/no-require-imports -- one registry for both */
    client = {
      apiGet: require("@/services/api").apiGet,
      banner: require("@/components/feedback/NetworkStatusBanner").NetworkStatusBanner,
    };
    /* eslint-enable @typescript-eslint/no-require-imports */
  });
  if (!client) throw new Error("the API client did not load");
  return client;
};

it("shows the network banner when a request fails", async () => {
  const { apiGet, banner } = loadClient();

  await apiGet("/geocode/reverse");

  expect(mockRequest).toHaveBeenCalled();
  expect(banner.showOffline).toHaveBeenCalledTimes(1);
});

// Background work the reader never asked for fails without a word.
it("shows no banner when a quiet request fails", async () => {
  const { apiGet, banner } = loadClient();

  const result = await apiGet("/geocode/reverse", {}, { quiet: true });

  expect(result.success).toBe(false);
  expect(banner.showOffline).not.toHaveBeenCalled();
  expect(banner.showSlow).not.toHaveBeenCalled();
  expect(banner.showError).not.toHaveBeenCalled();
});
