import { processColor } from "react-native";
import { render, screen } from "@testing-library/react-native";

import { BrandMark } from "@/components/ui/brand-mark";
import { BRAND_MARK } from "@/constants/BrandMark";

const MARK = "brand-mark-test";
const HIDDEN = { includeHiddenElements: true } as const;

describe("BrandMark", () => {
  it("draws the icon's mark in the colour it is given", async () => {
    await render(<BrandMark size={24} color="#123456" testID={MARK} />);
    const path = screen.getByTestId(MARK, HIDDEN);
    expect(path.props.d).toBe(BRAND_MARK.path);
    expect(path.props.fill).toMatchObject({ payload: processColor("#123456") });
  });

  it("is a picture the screen reader passes over", async () => {
    await render(<BrandMark size={24} color="#123456" testID={MARK} />);
    expect(screen.queryByTestId(MARK)).toBeNull();
  });
});
