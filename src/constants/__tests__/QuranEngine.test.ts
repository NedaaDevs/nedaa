import { AYAH_PRESS_MS, ENGINE_LONG_PRESS_MS } from "@/constants/QuranEngine";

describe("the engine page's press timings", () => {
  it("ends the ayah sheet's press before the engine view claims the touch", () => {
    expect(AYAH_PRESS_MS).toBeLessThan(ENGINE_LONG_PRESS_MS);
  });
});
