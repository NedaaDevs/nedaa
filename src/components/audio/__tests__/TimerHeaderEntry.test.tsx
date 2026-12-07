import { Pressable } from "react-native";
import { screen, userEvent } from "@testing-library/react-native";

import { useTimerHeaderEntry } from "@/components/audio/TimerHeaderEntry";
import { MINUTE_MS, TIMER_ITEM, TIMER_KIND, type TimerItem } from "@/constants/AudioPlayer";
import i18n from "@/localization/i18n";
import { usePlaybackTimerStore } from "@/stores/playbackTimer";
import { renderWithTheme } from "@/test-helpers/theme";

jest.mock("@gorhom/bottom-sheet", () => jest.requireActual("@/test-helpers/bottomSheetMock"));
jest.mock("react-native-reanimated", () => jest.requireActual("@/test-helpers/reanimatedMock"));
jest.mock("react-native-safe-area-context", () => {
  const actual = jest.requireActual("react-native-safe-area-context");
  const { DYNAMIC_ISLAND_INSETS } = jest.requireActual("@/test-helpers/safeAreaInsets");
  return { ...actual, useSafeAreaInsets: () => DYNAMIC_ISLAND_INSETS };
});
jest.mock("@react-native-community/datetimepicker", () => {
  const { View } = jest.requireActual("react-native");
  return { __esModule: true, default: (props: object) => <View {...props} /> };
});

const t = i18n.t.bind(i18n);
const START = new Date(2026, 11, 7, 21, 0).getTime();
const store = () => usePlaybackTimerStore.getState();
const held = (minutesLeft: number) =>
  usePlaybackTimerStore.setState({
    timer: { kind: TIMER_KIND.MINUTES, minutes: 30, leftMs: minutesLeft * MINUTE_MS, since: null },
  });

beforeEach(() => {
  jest.useFakeTimers({ now: START });
  usePlaybackTimerStore.setState({ timer: null, owner: null, playing: false });
});
afterEach(() => jest.useRealTimers());

describe("useTimerHeaderEntry", () => {
  // Stands in for a header: the entry as its button, with the entry's sheet.
  const Header = ({ item }: { item: TimerItem }) => {
    const { action, sheet } = useTimerHeaderEntry(item);
    return (
      <>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={action.label}
          onPress={action.onPress}
        />
        {sheet}
      </>
    );
  };
  const show = () => renderWithTheme(<Header item={TIMER_ITEM.SURAH} />);

  it("is named Timer with no timer set", async () => {
    await show();
    expect(screen.getByRole("button", { name: t("quran.listen.timer.name") })).toBeTruthy();
    expect(screen.queryByText(t("audioPlayer.timer.help"))).toBeNull();
  });

  it("says what is left in its name while a timer runs", async () => {
    held(12);
    await show();
    const name = t("a11y.join", {
      first: t("quran.listen.timer.name"),
      second: t("audioPlayer.timer.left", { count: 12 }),
    });
    expect(screen.getByRole("button", { name })).toBeTruthy();
  });

  it("opens the timer's choices, and closes once one is set", async () => {
    await show();

    await userEvent.press(screen.getByRole("button", { name: t("quran.listen.timer.name") }));
    expect(screen.getByText(t("audioPlayer.timer.help"))).toBeTruthy();

    const fifteen = t("audioPlayer.timer.minutes", { count: 15 });
    await userEvent.press(screen.getByRole("radio", { name: new RegExp(`^${fifteen}`) }));
    expect(store().timer).toMatchObject({ kind: TIMER_KIND.MINUTES, minutes: 15 });
    expect(screen.queryByText(t("audioPlayer.timer.help"))).toBeNull();
  });
});
