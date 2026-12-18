import { trackIntervals } from "@/test-helpers/suiteIntervals";

const makeTimers = () => {
  const live = new Set<number>();
  let next = 1;
  const timers = {
    setInterval: (() => {
      const id = next++;
      live.add(id);
      return id;
    }) as unknown as typeof setInterval,
    clearInterval: ((id: number) => {
      live.delete(id);
    }) as unknown as typeof clearInterval,
  };
  return { timers, live };
};

describe("trackIntervals", () => {
  it("clears every interval a suite left running", () => {
    const { timers, live } = makeTimers();
    const clearLeft = trackIntervals(timers);

    timers.setInterval(() => undefined, 1000);
    timers.setInterval(() => undefined, 1000);
    expect(live.size).toBe(2);

    clearLeft();
    expect(live.size).toBe(0);
  });

  it("leaves alone an interval the suite already cleared", () => {
    const { timers, live } = makeTimers();
    const clearSpy = jest.spyOn(timers, "clearInterval");
    const clearLeft = trackIntervals(timers);
    const cleared = timers.setInterval(() => undefined, 1000);
    timers.clearInterval(cleared);
    clearSpy.mockClear();

    clearLeft();
    expect(clearSpy).not.toHaveBeenCalled();
    expect(live.size).toBe(0);
  });
});
