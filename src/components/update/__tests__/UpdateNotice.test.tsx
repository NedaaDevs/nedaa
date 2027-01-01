import { Linking } from "react-native";
import { act, screen, userEvent } from "@testing-library/react-native";

import { UpdateNotice } from "@/components/update/UpdateNotice";
import { APP_STATE } from "@/constants/AppState";
import i18n from "@/localization/i18n";
import { checkForUpdateIfDue } from "@/services/updateCheck";
import { useUpdateCheckStore } from "@/stores/updateCheck";
import { captureAppState, emitAppState } from "@/test-helpers/appStateMock";
import { controlProblems } from "@/test-helpers/controls";
import { renderWithTheme } from "@/test-helpers/theme";
import { offersUpdateCheck } from "@/utils/updateCheckOffered";

let mockFocused = true;
jest.mock("expo-router", () => ({ useIsFocused: () => mockFocused }));
jest.mock(
  "expo-sqlite/kv-store",
  () => jest.requireActual("@/test-helpers/memoryKvStore").memoryKvStoreModule
);
jest.mock("@/utils/updateCheckOffered", () => ({ offersUpdateCheck: jest.fn() }));
jest.mock("@/utils/appVersion", () => ({ appVersion: () => "3.9.0" }));
jest.mock("@/services/updateCheck", () => ({ checkForUpdateIfDue: jest.fn() }));

const t = i18n.t.bind(i18n);
const release = (version: string) => ({
  version,
  url: `https://github.com/nedaa-app/nedaa/releases/tag/v${version}`,
});
const LATEST = release("3.10.0");
const store = () => useUpdateCheckStore.getState();
const title = (version: string) => screen.queryByText(t("updateCheck.available", { version }));
const button = (name: string) => screen.getByRole("button", { name });

beforeEach(() => {
  jest.clearAllMocks();
  mockFocused = true;
  captureAppState();
  useUpdateCheckStore.setState(useUpdateCheckStore.getInitialState(), true);
  jest.mocked(offersUpdateCheck).mockReturnValue(true);
});

afterEach(() => jest.restoreAllMocks());

it("names the newer version, with reachable and named controls", async () => {
  store().noteLatest(LATEST);
  await renderWithTheme(<UpdateNotice />);
  expect(title("3.10.0")).toBeTruthy();
  expect(controlProblems()).toEqual([]);
});

it("opens the release page in the browser", async () => {
  const openURL = jest.spyOn(Linking, "openURL").mockResolvedValue(undefined);
  store().noteLatest(LATEST);
  await renderWithTheme(<UpdateNotice />);
  const open = button(t("updateCheck.openPage"));
  expect(open.props.accessibilityHint).toBe(t("a11y.opensInBrowser"));
  await userEvent.press(open);
  expect(openURL).toHaveBeenCalledWith(LATEST.url);
});

it("goes when dismissed, until a newer version is out", async () => {
  store().noteLatest(LATEST);
  await renderWithTheme(<UpdateNotice />);
  await userEvent.press(button(t("updateCheck.skip")));
  expect(title("3.10.0")).toBeNull();

  await act(async () => store().noteLatest(LATEST));
  expect(title("3.10.0")).toBeNull();

  await act(async () => store().noteLatest(release("3.10.1")));
  expect(title("3.10.1")).toBeTruthy();
});

it("draws nothing when the installed version is the latest", async () => {
  store().noteLatest(release("3.9.0"));
  await renderWithTheme(<UpdateNotice />);
  expect(title("3.9.0")).toBeNull();
});

it("looks for an update on opening and on each return to the app", async () => {
  await renderWithTheme(<UpdateNotice />);
  expect(checkForUpdateIfDue).toHaveBeenCalledTimes(1);
  await act(async () => emitAppState(APP_STATE.BACKGROUND, APP_STATE.ACTIVE));
  expect(checkForUpdateIfDue).toHaveBeenCalledTimes(2);
});

it("does not look while another screen is open", async () => {
  mockFocused = false;
  await renderWithTheme(<UpdateNotice />);
  await act(async () => emitAppState(APP_STATE.BACKGROUND, APP_STATE.ACTIVE));
  expect(checkForUpdateIfDue).not.toHaveBeenCalled();
});

it("neither looks nor draws in an install that never asks", async () => {
  jest.mocked(offersUpdateCheck).mockReturnValue(false);
  store().noteLatest(LATEST);
  await renderWithTheme(<UpdateNotice />);
  expect(title("3.10.0")).toBeNull();
  expect(checkForUpdateIfDue).not.toHaveBeenCalled();
});
