import { PixelRatio, Platform } from "react-native";

import { PlatformType } from "@/enums/app";
import { headersInPoints } from "@/utils/engineHeaderView";

const header = { surah: 18, x0: 100, y0: 200, x1: 900, y1: 260 };

beforeEach(() => jest.spyOn(PixelRatio, "get").mockReturnValue(2));
afterEach(() => jest.restoreAllMocks());

describe("headersInPoints", () => {
  it("turns Android's pixels into points", () => {
    jest.replaceProperty(Platform, "OS", PlatformType.ANDROID);
    expect(headersInPoints([header])).toEqual([{ surah: 18, x0: 50, y0: 100, x1: 450, y1: 130 }]);
  });

  it("keeps iOS's points", () => {
    jest.replaceProperty(Platform, "OS", PlatformType.IOS);
    expect(headersInPoints([header])).toEqual([header]);
  });
});
