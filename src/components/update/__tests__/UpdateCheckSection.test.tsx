import * as Application from "expo-application";
import { Linking } from "react-native";
import { act, screen, userEvent } from "@testing-library/react-native";

import { UpdateCheckSection } from "@/components/update/UpdateCheckSection";
import { TOAST_KIND } from "@/constants/Toast";
import { UPDATE_RESULT } from "@/constants/UpdateCheck";
import i18n from "@/localization/i18n";
import { checkForUpdate, type UpdateResult } from "@/services/updateCheck";
import { useToastStore } from "@/stores/toast";
import { useUpdateCheckStore } from "@/stores/updateCheck";
import { controlProblems } from "@/test-helpers/controls";
import { renderWithTheme } from "@/test-helpers/theme";
import { offersUpdateCheck } from "@/utils/updateCheckOffered";

let mockFocused = true;
jest.mock("expo-router", () => ({ useIsFocused: () => mockFocused }));
jest.mock(
  "expo-sqlite/kv-store",
  () => jest.requireActual("@/test-helpers/memoryKvStore").memoryKvStoreModule
);
jest.mock("react-native-reanimated", () => jest.requireActual("@/test-helpers/reanimatedMock"));
jest.mock("@/utils/updateCheckOffered", () => ({ offersUpdateCheck: jest.fn() }));
jest.mock("@/services/updateCheck", () => ({ checkForUpdate: jest.fn() }));

const t = i18n.t.bind(i18n);
const release = {
  version: "3.10.0",
  url: "https://github.com/nedaa-app/nedaa/releases/tag/v3.10.0",
};
const row = () => screen.getByRole("button", { name: new RegExp(`^${t("updateCheck.check")}`) });
const autoSwitch = () =>
  screen.getByRole("switch", { name: new RegExp(`^${t("updateCheck.auto")}`) });
const toast = () => useToastStore.getState().toast;

beforeEach(() => {
  jest.clearAllMocks();
  useToastStore.setState({ toast: null });
  useUpdateCheckStore.setState(useUpdateCheckStore.getInitialState(), true);
  mockFocused = true;
  jest.mocked(offersUpdateCheck).mockReturnValue(true);
});

afterEach(() => jest.restoreAllMocks());

it("has reachable and named controls", async () => {
  await renderWithTheme(<UpdateCheckSection />);
  expect(controlProblems()).toEqual([]);
});

it.each([
  [UPDATE_RESULT.UP_TO_DATE, TOAST_KIND.SUCCESS, "updateCheck.upToDate"],
  [UPDATE_RESULT.NO_RELEASE, TOAST_KIND.INFO, "updateCheck.noRelease"],
  [UPDATE_RESULT.OFFLINE, TOAST_KIND.WARNING, "updateCheck.offline"],
  [UPDATE_RESULT.RATE_LIMITED, TOAST_KIND.WARNING, "updateCheck.rateLimited"],
  [UPDATE_RESULT.FAILED, TOAST_KIND.ERROR, "updateCheck.failed"],
] as const)("says how a check ended: %s", async (kind, toastKind, key) => {
  jest.mocked(checkForUpdate).mockResolvedValue({ kind });
  await renderWithTheme(<UpdateCheckSection />);
  await userEvent.press(row());
  expect(toast()).toMatchObject({ kind: toastKind, message: t(key) });
  // The toast passes; the row keeps the answer.
  expect(row()).toHaveTextContent(new RegExp(t(key)));
});

const pageName = () => t("updateCheck.available", { version: "3.10.0" });
const pageRow = () => screen.queryByRole("link", { name: pageName() });

it("says that a newer version is out, and keeps a row that opens its page", async () => {
  const openURL = jest.spyOn(Linking, "openURL").mockResolvedValue(undefined);
  jest.replaceProperty(Application, "nativeApplicationVersion", "3.9.0");
  jest.mocked(checkForUpdate).mockImplementation(async () => {
    useUpdateCheckStore.getState().noteLatest(release);
    return { kind: UPDATE_RESULT.AVAILABLE, release };
  });
  await renderWithTheme(<UpdateCheckSection />);
  expect(pageRow()).toBeNull();
  await userEvent.press(row());

  expect(toast()).toMatchObject({
    kind: TOAST_KIND.INFO,
    message: t("updateCheck.available", { version: "3.10.0" }),
  });
  // The newer version's own row says it, above the check row, which does not repeat it.
  expect(row()).not.toHaveTextContent(new RegExp(pageName()));
  const names = screen.getAllByRole(/link|button/).map((node) => node.props.accessibilityLabel);
  expect(names.indexOf(pageName())).toBeLessThan(names.findIndex((name) => name !== pageName()));
  // The row outlasts the toast and a dismissed notice.
  useUpdateCheckStore.getState().dismiss(release.version);
  await userEvent.press(screen.getByRole("link", { name: pageName() }));
  expect(openURL).toHaveBeenCalledWith(release.url);
});

it("keeps no page row once the install has caught up", async () => {
  jest.replaceProperty(Application, "nativeApplicationVersion", "3.10.0");
  useUpdateCheckStore.getState().noteLatest(release);
  await renderWithTheme(<UpdateCheckSection />);
  expect(pageRow()).toBeNull();
});

it("tells no result after the screen is left", async () => {
  let finish: (result: UpdateResult) => void = () => {};
  jest.mocked(checkForUpdate).mockReturnValue(new Promise((resolve) => (finish = resolve)));
  const view = await renderWithTheme(<UpdateCheckSection />);
  await userEvent.press(row());
  mockFocused = false;
  await view.rerender(<UpdateCheckSection />);
  await act(async () => finish({ kind: UPDATE_RESULT.UP_TO_DATE }));
  expect(toast()).toBeNull();
});

it("frees the row when a check throws", async () => {
  jest.mocked(checkForUpdate).mockRejectedValueOnce(new Error("storage"));
  jest.mocked(checkForUpdate).mockResolvedValue({ kind: UPDATE_RESULT.UP_TO_DATE });
  await renderWithTheme(<UpdateCheckSection />);
  await userEvent.press(row());
  expect(toast()).toMatchObject({ kind: TOAST_KIND.ERROR, message: t("updateCheck.failed") });
  expect(screen.queryByText(t("updateCheck.checking"))).toBeNull();
  await userEvent.press(row());
  expect(toast()).toMatchObject({ kind: TOAST_KIND.SUCCESS });
});

it("holds the row still while a check runs", async () => {
  let finish: (result: UpdateResult) => void = () => {};
  jest.mocked(checkForUpdate).mockReturnValue(new Promise((resolve) => (finish = resolve)));
  await renderWithTheme(<UpdateCheckSection />);
  await userEvent.press(row());

  expect(row().props.accessibilityState).toMatchObject({ busy: true });
  expect(screen.getByText(t("updateCheck.checking"))).toBeTruthy();
  await userEvent.press(row());
  expect(checkForUpdate).toHaveBeenCalledTimes(1);

  await act(async () => finish({ kind: UPDATE_RESULT.UP_TO_DATE }));
  expect(screen.queryByText(t("updateCheck.checking"))).toBeNull();
});

it("turns the automatic check off and on", async () => {
  await renderWithTheme(<UpdateCheckSection />);
  const initial = useUpdateCheckStore.getState().autoCheck;
  await userEvent.press(autoSwitch());
  expect(useUpdateCheckStore.getState().autoCheck).toBe(!initial);
  await userEvent.press(autoSwitch());
  expect(useUpdateCheckStore.getState().autoCheck).toBe(initial);
});

it("draws nothing in an install that never asks", async () => {
  jest.mocked(offersUpdateCheck).mockReturnValue(false);
  await renderWithTheme(<UpdateCheckSection />);
  expect(screen.queryAllByRole("button")).toHaveLength(0);
  expect(screen.queryAllByRole("switch")).toHaveLength(0);
});
