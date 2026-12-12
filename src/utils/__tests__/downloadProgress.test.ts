import { downloadFraction, readDownloadProgress } from "@/utils/downloadProgress";

describe("downloadFraction", () => {
  it("reads iOS BigInt byte counts as a plain fraction", () => {
    expect(downloadFraction(BigInt(25), BigInt(100))).toBe(0.25);
    expect(downloadFraction(50, 200)).toBe(0.25);
  });

  it("is null until the total is known", () => {
    expect(downloadFraction(BigInt(10), BigInt(0))).toBeNull();
    expect(downloadFraction(10, -1)).toBeNull();
  });
});

describe("readDownloadProgress", () => {
  it("turns iOS BigInt counts into numbers", () => {
    expect(readDownloadProgress({ bytesWritten: BigInt(500), totalBytes: BigInt(2_000) })).toEqual({
      written: 500,
      total: 2_000,
    });
  });

  it.each([
    ["no Content-Length", BigInt(-1)],
    ["a zero total", BigInt(0)],
    ["a number total of -1", -1],
  ])("has no total for %s", (_name, totalBytes) => {
    expect(readDownloadProgress({ bytesWritten: BigInt(10), totalBytes })).toEqual({
      written: 10,
      total: null,
    });
  });

  it("keeps the fraction for counts past MAX_SAFE_INTEGER", () => {
    const total = BigInt(Number.MAX_SAFE_INTEGER) * BigInt(4);
    expect(downloadFraction(total / BigInt(4), total)).toBeCloseTo(0.25, 12);
  });
});
