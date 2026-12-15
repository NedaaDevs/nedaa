import { act, screen, userEvent } from "@testing-library/react-native";

import QuickActions from "@/components/quran/engine/sheet/QuickActions";
import { DONE_MS } from "@/components/quran/engine/sheet/useDoneMoment";
import i18n from "@/localization/i18n";
import { renderWithTheme } from "@/test-helpers/theme";

const t = i18n.t.bind(i18n);

const renderActions = () =>
  renderWithTheme(
    <QuickActions
      ready
      onPlay={jest.fn()}
      onBookmark={jest.fn()}
      onCopyAyah={jest.fn(async () => true)}
      onCopyWord={null}
      onShareText={jest.fn(async () => true)}
      onShareImage={jest.fn()}
    />
  );

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

describe("QuickActions", () => {
  it("shows Copied for a moment, then Copy again", async () => {
    const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
    await renderActions();
    await user.press(screen.getByRole("button", { name: t("quran.action.copy") }));
    expect(screen.getByText(t("quran.action.copied"))).toBeOnTheScreen();
    await act(async () => jest.runOnlyPendingTimers());
    expect(screen.getByText(t("quran.action.copy"))).toBeOnTheScreen();
  });

  it("leaves no timer behind when the sheet closes right after Copy", async () => {
    const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
    const set = jest.spyOn(global, "setTimeout");
    const clear = jest.spyOn(global, "clearTimeout");
    const { unmount } = await renderActions();
    await user.press(screen.getByRole("button", { name: t("quran.action.copy") }));
    const at = set.mock.calls.findIndex(([, ms]) => ms === DONE_MS);
    const timer = set.mock.results[at]?.value;
    expect(timer).toBeDefined();
    await act(async () => unmount());
    expect(clear).toHaveBeenCalledWith(timer);
  });
});
