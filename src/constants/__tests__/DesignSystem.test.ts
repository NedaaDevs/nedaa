import { PLAIN_SKY } from "@/constants/DesignSystem";

const LIGHT_THEME = "@nedaa/design-system/theme/light.json";

type Layer = { type: string; stops?: [string, number][] };

/** Loads the sky constants over a light theme with one stop moved. */
const loadWithOffset = (offset: number) =>
  jest.isolateModules(() => {
    jest.doMock(LIGHT_THEME, () => {
      const theme = structuredClone(jest.requireActual(LIGHT_THEME));
      const layers: Layer[] = theme.semantic[PLAIN_SKY].layers;
      const linear = layers.find(({ stops }) => stops !== undefined);
      if (linear?.stops) linear.stops[0][1] = offset;
      return theme;
    });
    jest.requireActual("@/constants/Sky");
  });

describe("design system stops", () => {
  afterEach(() => jest.dontMock(LIGHT_THEME));

  it("loads a stop with an offset from 0 to 1", () => {
    expect(() => loadWithOffset(0.5)).not.toThrow();
  });

  it.each([2, -0.1, Number.NaN])("refuses a stop at offset %s at load", (offset) => {
    expect(() => loadWithOffset(offset)).toThrow(/malformed/);
  });
});
