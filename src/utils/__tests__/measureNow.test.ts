import type { ViewInstance } from "react-native";

import { measureNow } from "@/utils/measureNow";

/** A view whose measurement comes back as `box`, on the same stack as Fabric's does. */
const viewAt = (x: number, y: number, width: number, height: number) =>
  ({
    measureInWindow: (callback: (...box: number[]) => void) => callback(x, y, width, height),
  }) as unknown as ViewInstance;

describe("measureNow", () => {
  it("hands over a laid-out view's box in window points", () => {
    const report = jest.fn();

    measureNow(viewAt(0, 300, 390, 844), report);

    expect(report).toHaveBeenCalledWith({ x: 0, y: 300, width: 390, height: 844 });
  });

  // Fabric answers a view missing from its tree, or not laid out, with an empty box.
  it("hands over nothing for the empty box of a view not laid out", () => {
    const report = jest.fn();

    measureNow(viewAt(0, 0, 0, 0), report);

    expect(report).not.toHaveBeenCalled();
  });

  it("hands over nothing once the view has unmounted", () => {
    const report = jest.fn();

    measureNow(null, report);

    expect(report).not.toHaveBeenCalled();
  });
});
