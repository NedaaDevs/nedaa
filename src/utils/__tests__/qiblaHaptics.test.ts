import { QiblaHapticEventKind, QiblaTickLevel, type QiblaTickLevelValue } from "@/enums/compass";
import {
  INITIAL_QIBLA_HAPTIC_STATE,
  pauseQiblaHaptics,
  QIBLA_HAPTICS,
  stepQiblaHaptics,
  type QiblaHapticEvent,
} from "@/utils/qiblaHaptics";

const QIBLA = 244;
const TICK_GAP_MS = QIBLA_HAPTICS.MIN_TICK_INTERVAL_MS;

type Run = { target?: number | null; graded?: boolean; gapMs?: number };

/** Plays a heading sequence and returns one event (or null) per sample. */
const play = (
  headings: number[],
  { target = QIBLA, graded = true, gapMs = TICK_GAP_MS }: Run = {}
) => {
  let state = INITIAL_QIBLA_HAPTIC_STATE;
  return headings.map((heading, index) => {
    const result = stepQiblaHaptics({
      heading,
      target,
      graded,
      now: index * gapMs,
      previous: state,
    });
    state = result.state;
    return result.event;
  });
};

/** Threads state across hand-driven samples and pauses. */
const stepper = () => {
  let state = INITIAL_QIBLA_HAPTIC_STATE;
  const step = (heading: number, now: number, { graded = true, target = QIBLA } = {}) => {
    const result = stepQiblaHaptics({ heading, target, graded, now, previous: state });
    state = result.state;
    return result.event;
  };
  const pause = (heading: number, target: number | null = QIBLA) => {
    state = pauseQiblaHaptics({ heading, target, previous: state });
  };
  return { step, pause };
};

const tick = (level: QiblaTickLevelValue): QiblaHapticEvent => ({
  kind: QiblaHapticEventKind.TICK,
  level,
});
const LOCK: QiblaHapticEvent = { kind: QiblaHapticEventKind.LOCK };
const FAR = tick(QiblaTickLevel.FAR);
const NEAR = tick(QiblaTickLevel.NEAR);
const CLOSE = tick(QiblaTickLevel.CLOSE);

describe("stepQiblaHaptics", () => {
  it("stays silent on the first sample and while the heading is still", () => {
    expect(play([100, 100, 100.4, 99.7, 100])).toEqual([null, null, null, null, null]);
  });

  it.each([
    // Far out (offset beyond 45): a tick on each 15° boundary.
    ["far, turning right", [100, 108, 112, 128], [null, null, FAR, FAR]],
    // 15 to 45 out: every 5°.
    ["near", [203, 208, 210.5, 215.5], [null, NEAR, NEAR, NEAR]],
    // 5 to 15 out: every 2.5°.
    ["close", [229.5, 233, 235.5, 238], [null, CLOSE, CLOSE, CLOSE]],
  ])("ticks on fixed steps that tighten toward the Qibla: %s", (_name, headings, events) => {
    expect(play(headings)).toEqual(events);
  });

  it("ticks the same crossing in both directions", () => {
    expect(play([203, 208, 202])).toEqual([null, NEAR, NEAR]);
  });

  it("ignores jitter at a step edge until the heading clears it by the margin", () => {
    // The 15° boundary of a far cell sits at offset -60 (heading 184).
    expect(play([182, 184.5, 183.8, 184.6, 183.9, 185.5])).toEqual([
      null,
      null,
      null,
      null,
      null,
      FAR,
    ]);
  });

  it("wraps across north without a spurious tick", () => {
    // Target 10: north is 10° away, inside the close zone.
    expect(play([357, 359.5, 1.5, 3.5], { target: 10 })).toEqual([null, CLOSE, CLOSE, null]);
  });

  it("wraps across the point opposite the Qibla", () => {
    // Offset 180 is a far boundary: crossing it from 175 to -175 ticks once.
    expect(play([59, 69], { target: QIBLA })).toEqual([null, FAR]);
  });

  it("plays one lock on entering the band, nothing inside it, nothing on leaving", () => {
    expect(play([234, 236, 240, 242, 244, 246, 250, 253])).toEqual([
      null,
      CLOSE,
      LOCK,
      null,
      null,
      null,
      null,
      null,
    ]);
  });

  it("holds the lock until the heading leaves the wider exit band", () => {
    // Enter at 5, wander to 7.5 (inside the 8° exit), come back: still one lock.
    expect(play([236, 240, 236.5, 241])).toEqual([null, LOCK, null, null]);
    // Leave past 8 (silent), come back in: a second entry, a second lock.
    expect(play([236, 240, 234, 240])).toEqual([null, LOCK, null, LOCK]);
  });

  it("never locks and never grades the ticks when the reading is rough", () => {
    // Rough: a 15° grid on the heading itself, so no tick hints at arrival.
    expect(play([200, 214, 229, 244.5, 246], { graded: false })).toEqual([
      null,
      FAR,
      FAR,
      FAR,
      null,
    ]);
    // Near north a graded reading would tick CLOSE; a rough one stays FAR.
    expect(play([355, 5], { graded: false })).toEqual([null, FAR]);
  });

  it("ticks on the 45° detents when there is no Qibla", () => {
    expect(play([10, 30, 50, 80], { target: null })).toEqual([null, null, FAR, null]);
  });

  it("rate-limits a fast spin to one tick per interval", () => {
    // Each sample crosses a step, but only every second one is far enough apart.
    const events = play([200, 206, 212, 218], { gapMs: TICK_GAP_MS / 2 });
    expect(events).toEqual([null, NEAR, null, NEAR]);
  });

  it("plays the lock even inside the tick interval", () => {
    expect(play([234, 236, 240], { gapMs: 1 })).toEqual([null, CLOSE, LOCK]);
  });

  it("plays one lock while trust drifts and the heading holds still", () => {
    const { step } = stepper();
    const rough = { graded: false };
    expect([step(236, 0), step(240, 100)]).toEqual([null, LOCK]);
    expect([step(240, 200, rough), step(240, 300)]).toEqual([null, null]);
    // Leaving past the exit band re-arms it, whatever the trust was meanwhile.
    expect([step(260, 400, rough), step(240, 500)]).toEqual([null, LOCK]);
  });

  it("plays one lock across a pause at the same spot", () => {
    const { step, pause } = stepper();
    expect([step(236, 0), step(240, 100)]).toEqual([null, LOCK]);
    pause(241);
    expect(step(240, 200)).toBeNull();
    // A turn away during the pause re-arms it.
    pause(260);
    expect(step(240, 300)).toEqual(LOCK);
  });

  it("resets without a tick when the mode changes", () => {
    const { step } = stepper();
    expect(step(200, 0, { graded: false })).toBeNull();
    expect(step(201, 100)).toBeNull();
    expect(step(206, 200)).toEqual(NEAR);
  });
});
