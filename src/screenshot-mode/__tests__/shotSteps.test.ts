import { SHOT_STEP, decodeShotSteps, encodeShotSteps } from "@/screenshot-mode/shotSteps";

describe("shot steps", () => {
  it("round-trips an ordered list through the link", () => {
    const steps = [
      { do: SHOT_STEP.RUN_CLOCK },
      { do: SHOT_STEP.WAIT, ms: 1500 },
      { do: SHOT_STEP.OPEN, target: "task" },
    ] as const;

    expect(decodeShotSteps(encodeShotSteps(steps))).toEqual(steps);
  });

  it("reads no steps as an empty list", () => {
    expect(decodeShotSteps(null)).toEqual([]);
  });

  it("rejects a step the vocabulary does not have", () => {
    expect(decodeShotSteps(JSON.stringify([{ do: "tap" }]))).toBeNull();
  });

  it("rejects an open with nothing to open", () => {
    expect(decodeShotSteps(JSON.stringify([{ do: SHOT_STEP.OPEN }]))).toBeNull();
  });

  it("rejects a wait with no length", () => {
    expect(decodeShotSteps(JSON.stringify([{ do: SHOT_STEP.WAIT }]))).toBeNull();
  });
});
