import { BACK_DESTINATION } from "@/constants/BackDestinations";
import { controlScreenHref } from "@/utils/controlScreen";

describe("controlScreenHref", () => {
  it("names the screen of each route a Control sends", () => {
    expect(controlScreenHref("compass")).toBe(BACK_DESTINATION.COMPASS.href);
    expect(controlScreenHref("athkar")).toBe(BACK_DESTINATION.ATHKAR.href);
    expect(controlScreenHref("")).toBe(BACK_DESTINATION.HOME.href);
  });

  it("ignores a route no Control sends", () => {
    expect(controlScreenHref(null)).toBeNull();
    expect(controlScreenHref("settings")).toBeNull();
    expect(controlScreenHref("/compass")).toBeNull();
  });
});
