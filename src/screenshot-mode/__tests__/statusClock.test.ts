import { androidDemoClock, iosStatusTime } from "@/screenshot-mode/statusClock";

describe("the status bar's clock", () => {
  it.each([
    ["00:15", "12:15"],
    ["09:41", "9:41"],
    ["12:00", "12:00"],
    ["17:10", "5:10"],
    ["23:59", "11:59"],
  ])("shows %s on iOS as %s", (clock, shown) => {
    expect(iosStatusTime(clock)).toBe(shown);
  });

  it("gives Android's demo mode hhmm", () => {
    expect(androidDemoClock("00:15")).toBe("0015");
  });
});
