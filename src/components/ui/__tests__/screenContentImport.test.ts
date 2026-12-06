// No Tamagui config exists here: a token read on import fails this suite.
import { SCREEN_GUTTER } from "@/components/ui/screen-content";

describe("screen-content on import", () => {
  it("loads before a Tamagui config exists", () => {
    expect(SCREEN_GUTTER).toBe("$screen");
  });
});
