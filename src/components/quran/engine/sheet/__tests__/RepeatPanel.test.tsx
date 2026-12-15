import { act, screen, userEvent } from "@testing-library/react-native";

import { RepeatRound } from "@/components/audio/RepeatRound";
import { RepeatPanel } from "@/components/quran/engine/sheet/RepeatPanel";
import type { RepeatChoice } from "@/services/quran-audio/repeatPlan";
import { REPEAT_EACH, REPEAT_PASSAGE } from "@/constants/QuranRepeat";
import { AppLocale } from "@/enums/app";
import i18n from "@/localization/i18n";
import { useAppStore } from "@/stores/app";
import { controlProblems } from "@/test-helpers/controls";
import { renderWithTheme } from "@/test-helpers/theme";

jest.mock("react-native-reanimated", () => jest.requireActual("@/test-helpers/reanimatedMock"));
jest.mock("@/hooks/useHaptic", () => jest.requireActual("@/test-helpers/hapticMock"));

const t = i18n.t.bind(i18n);
const AYAHS: Record<number, number> = { 1: 7, 2: 286, 3: 200 };
const ayahsIn = (surah: number) => AYAHS[surah] ?? 0;

const renderPanel = async (start = { surah: 2, ayah: 286 }, starts = true) => {
  const onStart = jest.fn(async (_choice: RepeatChoice) => starts);
  await renderWithTheme(<RepeatPanel start={start} ayahsIn={ayahsIn} onStart={onStart} />);
  return onStart;
};
// The choice the last Start passed.
const chosen = (onStart: jest.Mock<Promise<boolean>, [RepeatChoice]>) =>
  onStart.mock.calls.at(-1)?.[0];
const start = () => userEvent.press(screen.getByRole("button", { name: t("quran.repeat.start") }));
// One step on the From (0) or To (1) stepper, as a screen reader's swipe
// takes it: a press holds long enough on a slow runner to step twice.
const step = (which: 0 | 1) =>
  act(() =>
    screen
      .getAllByRole("adjustable")
      [which].props.onAccessibilityAction({ nativeEvent: { actionName: "increment" } })
  );

afterEach(() => i18n.changeLanguage("en"));

describe("RepeatPanel", () => {
  it("opens on the pressed ayah, once each, three times over", async () => {
    const onStart = await renderPanel();
    await start();
    expect(onStart).toHaveBeenCalledWith({
      from: { surah: 2, ayah: 286 },
      to: { surah: 2, ayah: 286 },
      each: REPEAT_EACH.ONCE,
      passage: REPEAT_PASSAGE.THREE,
    });
  });

  it("steps To across the surah's end", async () => {
    const onStart = await renderPanel();
    await step(1);
    await step(1);
    await start();
    expect(chosen(onStart)?.to).toEqual({ surah: 3, ayah: 2 });
  });

  it("takes To along when From moves past it", async () => {
    const onStart = await renderPanel();
    await step(0);
    await start();
    const { from, to } = chosen(onStart) ?? {};
    expect([from, to]).toEqual([
      { surah: 3, ayah: 1 },
      { surah: 3, ayah: 1 },
    ]);
  });

  it("passes each ayah's times and Until I stop", async () => {
    const onStart = await renderPanel();
    await userEvent.press(
      screen.getByRole("radio", { name: t("quran.repeat.times", { count: 5 }) })
    );
    await userEvent.press(screen.getByRole("radio", { name: t("quran.repeat.untilStop") }));
    await start();
    expect(chosen(onStart)).toMatchObject({
      each: REPEAT_EACH.FIVE,
      passage: REPEAT_PASSAGE.UNTIL_STOP,
    });
  });

  it("says when the repeat did not start", async () => {
    await renderPanel(undefined, false);
    await start();
    expect(screen.getByText(t("quran.ayahSheet.playFailed"))).toBeTruthy();
  });

  it("names, roles and sizes every control", async () => {
    await renderPanel();
    expect(controlProblems()).toEqual([]);
  });
});

describe("RepeatRound", () => {
  it("shows the round of the rounds and says it", async () => {
    await renderWithTheme(<RepeatRound repeat={{ round: 2, rounds: 3 }} />);
    expect(screen.getByText("2 of 3")).toBeTruthy();
    expect(screen.getByLabelText("Round 2 of 3")).toBeTruthy();
  });

  it("shows the round alone until stopped, and says it goes on", async () => {
    await renderWithTheme(<RepeatRound repeat={{ round: 4, rounds: null }} />);
    expect(screen.getByText("4")).toBeTruthy();
    expect(screen.getByLabelText("Round 4, repeats until you stop")).toBeTruthy();
  });
});

describe("the Repeat panel in Arabic", () => {
  afterEach(() => useAppStore.setState({ locale: AppLocale.EN }));

  it("writes every count in Arabic digits", async () => {
    useAppStore.setState({ locale: AppLocale.AR });
    await i18n.changeLanguage(AppLocale.AR);
    await renderPanel();

    for (const digits of ["٢", "٥", "١٠"]) expect(screen.getByText(digits)).toBeOnTheScreen();
    expect(screen.getAllByText("٣")).toHaveLength(2);
    expect(screen.queryByText(/[0-9]/)).toBeNull();
  });
});

describe("the times an ayah plays, in Arabic", () => {
  it.each([
    [0, "دون تكرار"],
    [1, "مرة واحدة"],
    [2, "مرتان"],
    [3, "٣ مرات"],
    [11, "١١ مرة"],
    [100, "١٠٠ مرة"],
  ])("reads %i as %s", async (count, text) => {
    await i18n.changeLanguage("ar");
    expect(t("quran.repeat.times", { count })).toBe(text);
  });
});
