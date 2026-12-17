// First: expo-router's testing library re-mocks Reanimated as it loads, and
// the screen must bind to the mock below, not to its empty one.
import StepScreen from "@/app/umrah/step";
import { StyleSheet, Text } from "react-native";
import { usePathname } from "expo-router";
import { act, fireEvent, userEvent, within } from "@testing-library/react-native";
import { renderRouter, screen } from "expo-router/testing-library";

import { QURAN_VERSE_TEST_ID } from "@/components/quran/QuranVerse";
import { PANE_PART } from "@/components/ui/pane-pair";
import { umrahRiteRowId } from "@/components/umrah/UmrahRiteList";
import { SKY_PART } from "@/components/ui/sky-background";
import { BACK_DESTINATION } from "@/constants/BackDestinations";
import { UMRAH_LAPS, UMRAH_STAGES } from "@/constants/UmrahGuide";
import { AppLocale } from "@/enums/app";
import {
  MIQAT_ID,
  UMRAH_AUDIENCE,
  UMRAH_COUNTED_RITE,
  UMRAH_STAGE,
  type Gender,
  type StageId,
} from "@/enums/umrah";
import { SimulatedClockContext } from "@/hooks/useTodayClock";
import i18n from "@/localization/i18n";
import { useAppStore } from "@/stores/app";
import { usePreferencesStore } from "@/stores/preferences";
import { useUmrahGuideStore } from "@/stores/umrahGuide";
import { captureAppState, emitAppState } from "@/test-helpers/appStateMock";
import { PHONE, WINDOWS, setWindow } from "@/test-helpers/window";
import { ThemeProvider } from "@/test-helpers/theme";
import type { ActiveProgress, MiqatId } from "@/types/umrah";
import { noLaps } from "@/utils/umrahLaps";
import { verseText } from "@/utils/quranVerse";
import { QURAN_VERSES } from "@/constants/QuranVerses.generated";
import { stageAt, stepAt } from "@/test-helpers/umrahStages";

jest.mock("react-native-reanimated", () => jest.requireActual("@/test-helpers/reanimatedMock"));
jest.mock("@gorhom/bottom-sheet", () => jest.requireActual("@/test-helpers/bottomSheetMock"));
jest.mock("@/utils/date", () => jest.requireActual("@/test-helpers/hijriDateMock"));
jest.mock("@/services/umrah-db", () => ({
  UmrahDB: {
    initialize: jest.fn(async () => {}),
    saveRecord: jest.fn(async () => {}),
    getHistory: jest.fn(async () => []),
  },
}));
jest.mock("@/utils/appLogger", () => ({
  AppLogger: { create: () => ({ i: jest.fn(), w: jest.fn(), e: jest.fn() }) },
}));

/** Tuesday 24 November 2026, 9:00 PM in Makkah. */
const NOW = new Date("2026-11-24T21:00:00+03:00");
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const SAI = UMRAH_STAGES.findIndex((stage) => stage.id === UMRAH_STAGE.SAI);

/** On Sa'i's first step, its last step taken `ago` before now. */
const onSai = (ago: number): ActiveProgress => {
  const lastStep = new Date(NOW.getTime() - ago).toISOString();
  return {
    currentStageIndex: SAI,
    currentStepIndex: 0,
    completedStages: [UMRAH_STAGE.IHRAM, UMRAH_STAGE.TAWAF],
    checklistState: {},
    visits: [],
    openVisit: { rite: UMRAH_STAGE.SAI, enteredAt: lastStep },
    legacyStartedAt: null,
    updatedAt: lastStep,
    laps: {
      ...noLaps(),
      [UMRAH_COUNTED_RITE.TAWAF]: Array.from({ length: UMRAH_LAPS }, () => lastStep),
    },
  };
};

const t = i18n.t.bind(i18n);
const store = () => useUmrahGuideStore.getState();

/** On the given step, every rite before it complete, its last step taken now. */
const onStep = (stage: StageId, step: string): ActiveProgress => ({
  currentStageIndex: stageAt(stage),
  currentStepIndex: stepAt(stage, step),
  completedStages: UMRAH_STAGES.slice(0, stageAt(stage)).map((s) => s.id),
  checklistState: {},
  visits: [],
  openVisit: null,
  legacyStartedAt: null,
  updatedAt: NOW.toISOString(),
  laps: noLaps(),
});

const Pathname = () => <Text testID="pathname">{usePathname()}</Text>;

const renderStep = (stageIndex = SAI) =>
  renderRouter(
    {
      [BACK_DESTINATION.UMRAH.route]: () => <Pathname />,
      [BACK_DESTINATION.UMRAH_PREPARE.route]: () => <Pathname />,
      [BACK_DESTINATION.UMRAH_MIQAT.route]: () => <Pathname />,
      "umrah/step": () => <StepScreen />,
    },
    {
      initialUrl: `/umrah/step?stageIndex=${stageIndex}`,
      wrapper: ({ children }) => (
        <ThemeProvider>
          <SimulatedClockContext value={NOW}>{children}</SimulatedClockContext>
        </ThemeProvider>
      ),
    }
  );

beforeEach(() => {
  captureAppState();
  useAppStore.setState({ locale: AppLocale.EN });
  usePreferencesStore.setState({ useWesternNumerals: true });
  useUmrahGuideStore.setState({ selectedGender: UMRAH_AUDIENCE.MAN, selectedMiqat: null });
});

/** Opens the step screen on `step`, for `audience`. */
const openStep = async (stage: StageId, step: string, audience: Gender = UMRAH_AUDIENCE.MAN) => {
  useUmrahGuideStore.setState({ activeProgress: onStep(stage, step), selectedGender: audience });
  await renderStep(stageAt(stage));
};

const nextButton = (name: string) => screen.getByRole("button", { name });

afterEach(() => {
  jest.restoreAllMocks();
});

describe("coming back to the step screen", () => {
  it("draws the sky under the screen", async () => {
    useUmrahGuideStore.setState({ activeProgress: onSai(2 * HOUR) });
    await renderStep();

    const sky = screen.getAllByTestId(SKY_PART.CANVAS, { includeHiddenElements: true });
    expect(sky).toHaveLength(1);
  });

  it("sends the reader to the guide's home after days away", async () => {
    useUmrahGuideStore.setState({ activeProgress: onSai(4 * DAY) });
    await renderStep();

    await act(() => emitAppState("background"));
    await act(() => emitAppState("active"));

    expect(screen.getByTestId("pathname")).toHaveTextContent(BACK_DESTINATION.UMRAH.href);
  });

  it("stays on the step after a shorter break", async () => {
    useUmrahGuideStore.setState({ activeProgress: onSai(2 * HOUR) });
    await renderStep();

    await act(() => emitAppState("background"));
    await act(() => emitAppState("active"));

    expect(screen.queryByTestId("pathname")).toBeNull();
  });
});

describe("with no Umrah under way", () => {
  it("keeps the way back to the guide", async () => {
    useUmrahGuideStore.setState({ activeProgress: null });
    await renderStep();

    await userEvent.press(screen.getByRole("button", { name: /^Back to/ }));

    expect(screen.getByTestId("pathname")).toHaveTextContent(BACK_DESTINATION.UMRAH.href);
  });
});

describe("the step frame", () => {
  it.each([UMRAH_STAGE.TAWAF, UMRAH_STAGE.SAI])(
    "keeps the %s lap target, undo and running visit across a fold",
    async (rite) => {
      jest.useFakeTimers();
      jest.setSystemTime(NOW);
      const phone = { ...PHONE, width: 390 };
      const openVisit = { rite, enteredAt: new Date(NOW.getTime() - HOUR).toISOString() };
      const countName = (number: number) =>
        rite === UMRAH_STAGE.TAWAF
          ? t("umrah.count.roundDone", { number })
          : t(number === 1 ? "umrah.count.reachedMarwa" : "umrah.count.reachedSafa");
      const counter = (number: number) => screen.getByRole("button", { name: countName(number) });
      try {
        await setWindow(phone);
        const step = rite === UMRAH_STAGE.TAWAF ? "tawaf-rounds" : "sai-laps";
        useUmrahGuideStore.setState({ activeProgress: { ...onStep(rite, step), openVisit } });
        await renderStep(stageAt(rite));
        expect(screen.queryByTestId(umrahRiteRowId(0))).toBeNull();

        await act(() => fireEvent(counter(1), "accessibilityTap"));
        const target = counter(2);
        const undo = screen.getByRole("button", { name: t("umrah.count.undo") });

        for (const window of [
          WINDOWS.duoInner,
          { width: WINDOWS.duoInner.height, height: WINDOWS.duoInner.width },
          WINDOWS.ipad11,
          phone,
        ]) {
          await setWindow(window);
          expect(counter(2)).toBe(target);
          expect(StyleSheet.flatten(target.props.style).minHeight).toBeGreaterThanOrEqual(44);
          expect(screen.getByRole("button", { name: t("umrah.count.undo") })).toBe(undo);
          expect(store().activeProgress?.laps[rite]).toHaveLength(1);
          expect(store().activeProgress?.openVisit).toEqual(openVisit);
          if (window === phone || window === WINDOWS.duoInner) {
            expect(screen.queryByTestId(umrahRiteRowId(0))).toBeNull();
          } else {
            const rites = within(screen.getByTestId(PANE_PART.START));
            expect(rites.getByTestId(umrahRiteRowId(stageAt(rite)))).toBeOnTheScreen();
            expect(
              within(screen.getByTestId(PANE_PART.END)).getByRole("button", {
                name: countName(2),
              })
            ).toBe(target);
          }
        }
      } finally {
        await setWindow(PHONE);
        jest.useRealTimers();
      }
    }
  );

  it("names the step's place in its rite and each rite's state", async () => {
    await openStep(UMRAH_STAGE.TAWAF, "tawaf-start");

    const total = UMRAH_STAGES[stageAt(UMRAH_STAGE.TAWAF)].steps.length;
    expect(screen.getByText(t("umrah.step.count", { current: 2, total }))).toBeTruthy();
    const ihram = t("umrah.stages.ihram.title");
    const tawaf = t("umrah.stages.tawaf.title");
    const sai = t("umrah.stages.sai.title");
    expect(
      screen.getByLabelText(t("a11y.join", { first: ihram, second: t("umrah.home.riteDone") }))
    ).toBeTruthy();
    expect(
      screen.getByLabelText(t("a11y.join", { first: tawaf, second: t("a11y.umrah.riteNow") }))
    ).toBeTruthy();
    expect(
      screen.getByLabelText(t("a11y.join", { first: sai, second: t("umrah.home.riteNotStarted") }))
    ).toBeTruthy();
  });

  it("names the next round on the button before it", async () => {
    await openStep(UMRAH_STAGE.TAWAF, "tawaf-start");

    await userEvent.press(nextButton(t("umrah.step.startRound", { number: 1 })));

    expect(store().activeProgress?.currentStepIndex).toBe(
      stepAt(UMRAH_STAGE.TAWAF, "tawaf-rounds")
    );
  });

  it("goes back one step from the square button", async () => {
    await openStep(UMRAH_STAGE.TAWAF, "tawaf-start");

    await userEvent.press(screen.getByRole("button", { name: t("umrah.step.previous") }));

    expect(store().activeProgress?.currentStepIndex).toBe(stepAt(UMRAH_STAGE.TAWAF, "tawaf-entry"));
  });
});

describe("the dua card", () => {
  it("shows the meaning first, then the pronunciation or the source on the switch", async () => {
    await openStep(UMRAH_STAGE.IHRAM, "ihram-niyyah");
    const dua = UMRAH_STAGES[0].steps[stepAt(UMRAH_STAGE.IHRAM, "ihram-niyyah")].dua!;

    expect(screen.getByText(dua.arabic!)).toBeTruthy();
    expect(screen.getByText(dua.translation.en)).toBeTruthy();

    await userEvent.press(screen.getByRole("radio", { name: t("umrah.dua.pronunciation") }));
    expect(screen.getByText(dua.transliteration.en)).toBeTruthy();
    expect(screen.queryByText(dua.translation.en)).toBeNull();

    await userEvent.press(screen.getByRole("radio", { name: t("umrah.dua.source") }));
    expect(screen.getByText(t(dua.source))).toBeTruthy();
  });

  it("shows the Arabic reader the source under the dua, with no switch", async () => {
    useAppStore.setState({ locale: AppLocale.AR });
    await openStep(UMRAH_STAGE.TAWAF, "tawaf-start");
    const dua = UMRAH_STAGES[1].steps[stepAt(UMRAH_STAGE.TAWAF, "tawaf-start")].dua!;

    expect(screen.getByText(t("umrah.dua.sourceLine", { source: t(dua.source) }))).toBeTruthy();
    expect(screen.getByText(t("umrah.sources.ibnUmar.tawafStart"))).toBeTruthy();
    expect(screen.queryByRole("radio")).toBeNull();
  });

  it("draws the Quran's du'a from its verse, in the Quran text font", async () => {
    await openStep(UMRAH_STAGE.TAWAF, "tawaf-rounds");
    const dua = UMRAH_STAGES[1].steps[stepAt(UMRAH_STAGE.TAWAF, "tawaf-rounds")].dua!;

    expect(screen.getByTestId(QURAN_VERSE_TEST_ID).props.accessibilityLabel).toBe(
      verseText(dua.verse!, QURAN_VERSES)
    );
  });
});

describe("a checklist", () => {
  it("holds the person on Tawaf until each item is ticked, or they leave them for later", async () => {
    await openStep(UMRAH_STAGE.TAWAF, "tawaf-checklist");
    const next = nextButton(t("umrah.step.continueTo", { name: t("umrah.stages.sai.title") }));

    expect(next).toBeDisabled();
    expect(screen.getByText(t("umrah.step.itemsLeft", { count: 2 }))).toBeTruthy();
    expect(screen.getByRole("button", { name: t("umrah.step.later") })).toBeTruthy();

    await userEvent.press(
      screen.getByRole("checkbox", { name: t("umrah.checklist.tawaf.prayer") })
    );
    await userEvent.press(
      screen.getByRole("checkbox", { name: t("umrah.checklist.tawaf.zamzam") })
    );

    expect(next).toBeEnabled();
    expect(screen.queryByText(t("umrah.step.itemsLeft", { count: 1 }))).toBeNull();
    expect(screen.queryByRole("button", { name: t("umrah.step.later") })).toBeNull();
  });

  it("moves on to Sa'i with the Tawaf items left for later", async () => {
    await openStep(UMRAH_STAGE.TAWAF, "tawaf-checklist");

    await userEvent.press(screen.getByRole("button", { name: t("umrah.step.later") }));
    const sai = t("umrah.stages.sai.title");
    expect(store().activeProgress?.completedStages).toContain(UMRAH_STAGE.TAWAF);
    await userEvent.press(
      screen.getByRole("button", { name: t("umrah.riteDone.start", { rite: sai }) })
    );

    expect(store().activeProgress?.currentStageIndex).toBe(SAI);
    expect(screen.getByText(t("umrah.steps.sai.safaStart.title"))).toBeTruthy();
  });

  it("offers no way past Tahallul's checklist but ticking it", async () => {
    await openStep(UMRAH_STAGE.TAHALLUL, "tahallul-checklist");

    expect(nextButton(t("umrah.completeUmrah"))).toBeDisabled();
    expect(screen.queryByRole("button", { name: t("umrah.step.later") })).toBeNull();
  });
});

describe("Ihram's steps", () => {
  it("names the rite after the one on screen while a later rite is under way", async () => {
    useUmrahGuideStore.setState({
      activeProgress: {
        ...onStep(UMRAH_STAGE.TAWAF, "tawaf-entry"),
        currentStepIndex: stepAt(UMRAH_STAGE.IHRAM, "ihram-ishtiraat"),
      },
    });
    await renderStep(stageAt(UMRAH_STAGE.IHRAM));

    const tawaf = t("umrah.stages.tawaf.title");
    expect(nextButton(t("umrah.nextStage", { name: tawaf }))).toBeTruthy();
  });

  it("lets the person skip the Ishtiraat", async () => {
    await openStep(UMRAH_STAGE.IHRAM, "ihram-ishtiraat");

    await userEvent.press(screen.getByRole("button", { name: t("umrah.step.skip") }));
    const tawaf = t("umrah.stages.tawaf.title");
    expect(
      screen.getByRole("header", {
        name: t("umrah.riteDone.ihramTitle"),
      })
    ).toBeTruthy();
    await userEvent.press(
      screen.getByRole("button", { name: t("umrah.riteDone.start", { rite: tawaf }) })
    );

    expect(store().activeProgress?.currentStageIndex).toBe(stageAt(UMRAH_STAGE.TAWAF));
    expect(screen.getByText(t("umrah.steps.tawaf.entry.title"))).toBeTruthy();
  });

  it("asks for the miqat when none is chosen, and names it once it is", async () => {
    await openStep(UMRAH_STAGE.IHRAM, "ihram-miqat-ref");
    expect(screen.getByText(t("umrah.miqat.notSet"))).toBeTruthy();

    await act(() => useUmrahGuideStore.setState({ selectedMiqat: MIQAT_ID.QARN_AL_MANAZIL }));
    expect(screen.getByText("Qarn al-Manazil")).toBeTruthy();

    await userEvent.press(screen.getByRole("button", { name: t("umrah.miqat.change") }));
    expect(screen.getByTestId("pathname")).toHaveTextContent(BACK_DESTINATION.UMRAH_MIQAT.href);
  });

  it.each<[MiqatId, string, string]>([
    [MIQAT_ID.TANIM, "umrah.prepare.miqat.insideResult", "umrah.prepare.miqat.byAirplane"],
    [
      MIQAT_ID.QARN_AL_MANAZIL,
      "umrah.prepare.miqat.byAirplane",
      "umrah.prepare.miqat.insideResult",
    ],
  ])("gives %s's note only", async (miqat, shown, hidden) => {
    useUmrahGuideStore.setState({ selectedMiqat: miqat });
    await openStep(UMRAH_STAGE.IHRAM, "ihram-miqat-ref");

    expect(screen.getByText(t(shown))).toBeTruthy();
    expect(screen.queryByText(t(hidden))).toBeNull();
  });

  it.each<[MiqatId | null, string]>([
    [null, "umrah.miqat.find"],
    [MIQAT_ID.QARN_AL_MANAZIL, "umrah.miqat.change"],
  ])("names where the miqat button leads, with %s chosen", async (miqat, label) => {
    useUmrahGuideStore.setState({ selectedMiqat: miqat });
    await openStep(UMRAH_STAGE.IHRAM, "ihram-miqat-ref");

    const button = screen.getByRole("button", { name: t(label) });
    expect(button.props.accessibilityHint).toBe(t("a11y.umrah.miqatFinderHint"));
  });

  it("shows a woman's garments only, with a way to Prepare", async () => {
    await openStep(UMRAH_STAGE.IHRAM, "ihram-garments-ref", UMRAH_AUDIENCE.WOMAN);

    expect(screen.getByText(t("umrah.prepare.ihram.womenHijab"))).toBeTruthy();
    expect(screen.queryByText(t("umrah.prepare.ihram.menRida"))).toBeNull();

    const prepare = screen.getByRole("button", { name: t("umrah.step.morePrepare") });
    expect(prepare.props.accessibilityHint).toBe(t("a11y.umrah.prepareHint"));
    await userEvent.press(prepare);
    expect(screen.getByTestId("pathname")).toHaveTextContent(BACK_DESTINATION.UMRAH_PREPARE.href);
  });

  it("heads each set of garments when the guide shows both", async () => {
    await openStep(UMRAH_STAGE.IHRAM, "ihram-garments-ref", UMRAH_AUDIENCE.BOTH);

    expect(screen.getByRole("header", { name: t("umrah.prepare.ihram.menTitle") })).toBeTruthy();
    expect(screen.getByRole("header", { name: t("umrah.prepare.ihram.womenTitle") })).toBeTruthy();
  });
});

describe("lines for men or women", () => {
  it.each([
    [UMRAH_AUDIENCE.MAN, ["umrah.steps.ihram.talbiyah.men"], ["umrah.steps.ihram.talbiyah.women"]],
    [
      UMRAH_AUDIENCE.WOMAN,
      ["umrah.steps.ihram.talbiyah.women"],
      ["umrah.steps.ihram.talbiyah.men"],
    ],
    [
      UMRAH_AUDIENCE.BOTH,
      ["umrah.steps.ihram.talbiyah.men", "umrah.steps.ihram.talbiyah.women"],
      [],
    ],
  ])("gives the Talbiyah's line for %s", async (audience, shown, hidden) => {
    await openStep(UMRAH_STAGE.IHRAM, "ihram-talbiyah", audience);

    shown.forEach((key) => expect(screen.getByText(t(key))).toBeTruthy());
    hidden.forEach((key) => expect(screen.queryByText(t(key))).toBeNull());
  });

  it.each([
    [UMRAH_AUDIENCE.MAN, true],
    [UMRAH_AUDIENCE.BOTH, true],
    [UMRAH_AUDIENCE.WOMAN, false],
  ])("gives %s the fast walk between the green markers: %s", async (audience, shown) => {
    await openStep(UMRAH_STAGE.SAI, "sai-laps", audience);
    // The line names the act first, then explains it.
    expect(screen.queryByText(/^Raml: walking fast between the two green markers/) !== null).toBe(
      shown
    );
  });

  it("puts a man's Idtiba after the Tawaf's opening dua", async () => {
    await openStep(UMRAH_STAGE.TAWAF, "tawaf-start");
    const dua = UMRAH_STAGES[1].steps[stepAt(UMRAH_STAGE.TAWAF, "tawaf-start")].dua!;

    const idtiba = t("umrah.steps.tawaf.start.idtiba");
    // Matches come back in the order they are drawn.
    const exact = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const drawn = screen.getAllByText(new RegExp(`^(${exact(dua.arabic!)}|${exact(idtiba)})$`));
    expect(drawn).toEqual([screen.getByText(dua.arabic!), screen.getByText(idtiba)]);
  });

  it("tells a woman only her part of Tahallul", async () => {
    await openStep(UMRAH_STAGE.TAHALLUL, "tahallul-haircut", UMRAH_AUDIENCE.WOMAN);

    expect(screen.getByText(t("umrah.steps.tahallul.instruction.women"))).toBeTruthy();
    expect(screen.queryByText(t("umrah.steps.tahallul.instruction.men"))).toBeNull();
  });
});

describe("the steps that draw", () => {
  const drawing = (name: string) =>
    screen.queryByTestId(`umrah-drawing-${name}`, { includeHiddenElements: true });

  it("opens Tawaf with the Kaaba plan, then the dua, then a man's Idtiba", async () => {
    await openStep(UMRAH_STAGE.TAWAF, "tawaf-start");
    const dua =
      UMRAH_STAGES[stageAt(UMRAH_STAGE.TAWAF)].steps[stepAt(UMRAH_STAGE.TAWAF, "tawaf-start")].dua!;

    // The rendered tree, walked in the order it is drawn.
    const order: string[] = [];
    type Drawn = string | { props: { testID?: string }; children: Drawn[] | null };
    const walk = (node: Drawn | Drawn[] | null): void => {
      if (node === null || typeof node === "string") return;
      if (Array.isArray(node)) return node.forEach((child) => walk(child));
      const { testID } = node.props;
      if (testID === "umrah-drawing-kaaba" || testID === "umrah-drawing-idtiba") order.push(testID);
      if (node.children?.includes(dua.arabic!)) order.push("dua");
      node.children?.forEach(walk);
    };
    walk(screen.toJSON());
    expect(order).toEqual(["umrah-drawing-kaaba", "dua", "umrah-drawing-idtiba"]);
  });

  it("leaves Idtiba out for a woman and keeps the Kaaba plan", async () => {
    await openStep(UMRAH_STAGE.TAWAF, "tawaf-start", UMRAH_AUDIENCE.WOMAN);

    expect(drawing("kaaba")).not.toBeNull();
    expect(drawing("idtiba")).toBeNull();
  });

  it("draws the Mas'a where Sa'i begins at Safa", async () => {
    await openStep(UMRAH_STAGE.SAI, "sai-safa-start");

    expect(drawing("masa")).not.toBeNull();
    expect(screen.getByRole("image", { name: t("a11y.umrah.drawing.masaMen") })).toBeTruthy();
  });

  it.each<[string, Gender, boolean, boolean]>([
    ["a man", UMRAH_AUDIENCE.MAN, true, false],
    ["a woman", UMRAH_AUDIENCE.WOMAN, false, true],
    ["both", UMRAH_AUDIENCE.BOTH, true, true],
  ])("draws the hair for %s at Tahallul", async (_, audience, heads, fingertip) => {
    await openStep(UMRAH_STAGE.TAHALLUL, "tahallul-haircut", audience);

    expect(drawing("heads") !== null).toBe(heads);
    expect(drawing("fingertip") !== null).toBe(fingertip);
  });
});
