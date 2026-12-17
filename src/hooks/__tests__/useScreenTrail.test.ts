import { renderHook } from "@testing-library/react-native";

import { LOG_EVENT } from "@/constants/LogEvents";
import { useScreenTrail } from "@/hooks/useScreenTrail";
import { AppLogger } from "@/utils/appLogger";

const mockSegments = { now: [] as string[] };
jest.mock("expo-router", () => ({ useSegments: () => mockSegments.now }));

const routes = (event: jest.SpyInstance) =>
  event.mock.calls.filter(([e]) => e === LOG_EVENT.SCREEN_SHOWN).map(([, f]) => f.route);

beforeEach(() => {
  mockSegments.now = [];
});
afterEach(() => jest.restoreAllMocks());

it("logs each screen's route pattern once, as the screen changes", async () => {
  const event = jest.spyOn(AppLogger, "event").mockImplementation(() => {});
  mockSegments.now = ["(tabs)"];
  const view = await renderHook(() => useScreenTrail());

  mockSegments.now = ["(tabs)"];
  await view.rerender({});
  mockSegments.now = ["settings", "alarm", "[type]"];
  await view.rerender({});

  expect(routes(event)).toEqual([["(tabs)"], ["settings", "alarm", "[type]"]]);
});

it("logs the not-found screen by its route name", async () => {
  const event = jest.spyOn(AppLogger, "event").mockImplementation(() => {});
  mockSegments.now = ["+not-found"];
  await renderHook(() => useScreenTrail());

  expect(routes(event)).toEqual([["+not-found"]]);
});
