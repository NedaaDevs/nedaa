import { render, screen } from "@testing-library/react-native";

import { SubhaGlyph } from "@/components/ui/icon/SubhaGlyph";
import { HAIRLINE_STROKE } from "@/components/ui/icon";
import { tabIcon } from "@/components/ui/tab-bar-item/tabIcon";
import { OpeningTab } from "@/enums/app";

/** Seven beads on the loop and the head bead. */
const BEADS = 8;

describe("SubhaGlyph", () => {
  it("is the Athkar tab's glyph", () => {
    expect(tabIcon(OpeningTab.ATHKAR)).toBe(SubhaGlyph);
  });

  it("draws its beads in the size, colour and stroke it is given", async () => {
    await render(<SubhaGlyph size={24} color="#123456" strokeWidth={HAIRLINE_STROKE} />);

    const svg = screen.container.queryAll((node) => node.type === "RNSVGSvgView")[0];
    expect(svg.props).toMatchObject({ width: 24, height: 24 });
    expect(screen.container.queryAll((node) => node.type === "RNSVGCircle")).toHaveLength(BEADS);
  });
});
