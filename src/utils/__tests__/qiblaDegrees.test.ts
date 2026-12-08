import { LTR_ISOLATE } from "@/utils/digits";
import { formatDegrees } from "@/utils/qiblaDegrees";

jest.mock("@/utils/number", () => ({ formatNumberToLocale: (value: string) => value }));

describe("formatDegrees", () => {
  it("isolates the figure with the degree sign after it", () => {
    expect(formatDegrees(244)).toBe(`${LTR_ISOLATE.OPEN}244°${LTR_ISOLATE.CLOSE}`);
  });
});
