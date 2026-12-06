import { foldArabic, stripTashkeel } from "@/utils/tashkeel";

describe("tashkeel", () => {
  it("strips the marks and keeps the letters", () => {
    expect(stripTashkeel("الحُصَري")).toBe("الحصري");
  });

  it("folds every alef to one and ى to ي", () => {
    expect(foldArabic("أحمد")).toBe("احمد");
    expect(foldArabic("إبراهيم آمين ٱلله")).toBe("ابراهيم امين الله");
    expect(foldArabic("الحصرى")).toBe("الحصري");
    expect(foldArabic("الحُصري")).toBe("الحصري");
  });
});
