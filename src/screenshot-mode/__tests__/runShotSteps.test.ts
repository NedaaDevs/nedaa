import { runShotSteps, type ShotHandlers } from "@/screenshot-mode/runShotSteps";
import { SHOT_STEP } from "@/screenshot-mode/shotSteps";

const noSleep = async () => {};
const always = () => true;

describe("runShotSteps", () => {
  it("runs the steps in order, waiting where a step says", async () => {
    const done: string[] = [];
    const handlers: ShotHandlers = {
      quran: {
        [SHOT_STEP.NEXT_PAGE]: () => {
          done.push("next");
        },
      },
    };
    const sleep = async (ms: number) => {
      done.push(`wait ${ms}`);
    };

    await runShotSteps({
      id: "page-turn",
      screen: "quran",
      steps: [{ do: SHOT_STEP.WAIT, ms: 800 }, { do: SHOT_STEP.NEXT_PAGE }],
      handlers,
      sleep,
      current: always,
    });

    expect(done).toEqual(["wait 800", "next"]);
  });

  it("names the shot and the step a screen cannot perform, before running any", async () => {
    const played = jest.fn();
    const handlers: ShotHandlers = { qibla: { [SHOT_STEP.PLAY_AUDIO]: played } };

    await expect(
      runShotSteps({
        id: "compass",
        screen: "qibla",
        steps: [{ do: SHOT_STEP.PLAY_AUDIO }, { do: SHOT_STEP.NEXT_PAGE }],
        handlers,
        sleep: noSleep,
        current: always,
      })
    ).rejects.toThrow("shot compass: qibla cannot next-page");
    expect(played).not.toHaveBeenCalled();
  });

  it("stops when another shot takes over during a wait, running no later step", async () => {
    let current = true;
    const clock = jest.fn();
    const sleep = async () => {
      current = false;
    };

    const finished = await runShotSteps({
      id: "clock",
      screen: "prayer-times",
      steps: [{ do: SHOT_STEP.WAIT, ms: 500 }, { do: SHOT_STEP.RUN_CLOCK }],
      handlers: { "prayer-times": { [SHOT_STEP.RUN_CLOCK]: clock } },
      sleep,
      current: () => current,
    });

    expect(finished).toBe(false);
    expect(clock).not.toHaveBeenCalled();
  });

  it("hands an aimed step its target", async () => {
    const opened = jest.fn();
    await runShotSteps({
      id: "challenge",
      screen: "alarm-challenge",
      steps: [{ do: SHOT_STEP.OPEN, target: "task" }],
      handlers: { "alarm-challenge": { [SHOT_STEP.OPEN]: opened } },
      sleep: noSleep,
      current: always,
    });
    expect(opened).toHaveBeenCalledWith({ do: SHOT_STEP.OPEN, target: "task" });
  });
});
