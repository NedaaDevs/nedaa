import { TERRAIN } from "@/constants/Terrain";
import {
  LANDFORM,
  TERRAIN_RULE,
  TERRAIN_SOURCE,
  climateTerrain,
  classifyTerrain,
  koppenCode,
  type TerrainInputs,
} from "@/utils/terrain/rule";

// Height, sea distance, climate and landform as the build measured them.
const CITIES: (TerrainInputs & { name: string; expected: number; source: string })[] = [
  {
    name: "Makkah",
    gid: 104515,
    demM: 333,
    coastKm: 60,
    climate: "BWh",
    landform: LANDFORM.MOUNTAINS,
    expected: TERRAIN.MAKKAH,
    source: TERRAIN_SOURCE.CUSTOM,
  },
  {
    name: "Madinah",
    gid: 109223,
    demM: 603,
    coastKm: 60,
    climate: "BWh",
    landform: LANDFORM.MOUNTAINS,
    expected: TERRAIN.MADINAH,
    source: TERRAIN_SOURCE.CUSTOM,
  },
  {
    name: "Riyadh",
    gid: 108410,
    demM: 612,
    coastKm: 60,
    climate: "BWh",
    landform: LANDFORM.PLAINS,
    expected: TERRAIN.DESERT,
    source: TERRAIN_SOURCE.CLIMATE,
  },
  {
    name: "Jeddah",
    gid: 105343,
    demM: 7,
    coastKm: 2.7,
    climate: "BWh",
    landform: LANDFORM.PLAINS,
    expected: TERRAIN.COAST,
    source: TERRAIN_SOURCE.COAST,
  },
  {
    name: "Cairo",
    gid: 360630,
    demM: 23,
    coastKm: 60,
    climate: "BWh",
    landform: LANDFORM.PLAINS,
    expected: TERRAIN.DESERT,
    source: TERRAIN_SOURCE.CLIMATE,
  },
  {
    name: "Istanbul",
    gid: 745044,
    demM: 39,
    coastKm: 0.6,
    climate: "Csa",
    landform: LANDFORM.HILLS,
    expected: TERRAIN.COAST,
    source: TERRAIN_SOURCE.COAST,
  },
  {
    name: "Jakarta",
    gid: 1642911,
    demM: 16,
    coastKm: 12.5,
    climate: "Af",
    landform: LANDFORM.PLAINS,
    expected: TERRAIN.COAST,
    source: TERRAIN_SOURCE.COAST,
  },
  {
    name: "London",
    gid: 2643743,
    demM: 25,
    coastKm: 35.9,
    climate: "Cfb",
    landform: LANDFORM.HILLS,
    expected: TERRAIN.GREEN,
    source: TERRAIN_SOURCE.CLIMATE,
  },
  {
    name: "Amman",
    gid: 250441,
    demM: 757,
    coastKm: 60,
    climate: "BSk",
    landform: LANDFORM.MOUNTAINS,
    expected: TERRAIN.MOUNTAINS,
    source: TERRAIN_SOURCE.LANDFORM,
  },
  {
    name: "Nairobi",
    gid: 184745,
    demM: 1684,
    coastKm: 60,
    climate: "Aw",
    landform: LANDFORM.MOUNTAINS,
    expected: TERRAIN.MOUNTAINS,
    source: TERRAIN_SOURCE.LANDFORM,
  },
  {
    name: "Johannesburg",
    gid: 993800,
    demM: 1767,
    coastKm: 60,
    climate: "Cwb",
    landform: LANDFORM.TABLELANDS,
    expected: TERRAIN.GREEN,
    source: TERRAIN_SOURCE.CLIMATE,
  },
  {
    name: "Denver",
    gid: 5419384,
    demM: 1636,
    coastKm: 60,
    climate: "Dfa",
    landform: LANDFORM.HILLS,
    expected: TERRAIN.GREEN,
    source: TERRAIN_SOURCE.CLIMATE,
  },
  {
    name: "Taif",
    gid: 107968,
    demM: 1672,
    coastKm: 60,
    climate: "BWh",
    landform: LANDFORM.MOUNTAINS,
    expected: TERRAIN.MOUNTAINS,
    source: TERRAIN_SOURCE.LANDFORM,
  },
  {
    name: "Abha",
    gid: 110690,
    demM: 2228,
    coastKm: 60,
    climate: "BWh",
    landform: LANDFORM.TABLELANDS,
    expected: TERRAIN.MOUNTAINS,
    source: TERRAIN_SOURCE.LANDFORM,
  },
  {
    name: "Tehran",
    gid: 112931,
    demM: 1178,
    coastKm: 60,
    climate: "BSk",
    landform: LANDFORM.MOUNTAINS,
    expected: TERRAIN.MOUNTAINS,
    source: TERRAIN_SOURCE.LANDFORM,
  },
  {
    name: "Beijing",
    gid: 1816670,
    demM: 49,
    coastKm: 60,
    climate: "BSk",
    landform: LANDFORM.PLAINS,
    expected: TERRAIN.DESERT,
    source: TERRAIN_SOURCE.CLIMATE,
  },
  {
    name: "Toronto",
    gid: 6167865,
    demM: 161,
    coastKm: 60,
    climate: "Dfb",
    landform: LANDFORM.TABLELANDS,
    expected: TERRAIN.SNOW,
    source: TERRAIN_SOURCE.CLIMATE,
  },
  {
    name: "Taipei",
    gid: 1668341,
    demM: 5,
    coastKm: 12.5,
    climate: "Cfa",
    landform: LANDFORM.PLAINS,
    expected: TERRAIN.COAST,
    source: TERRAIN_SOURCE.COAST,
  },
  {
    name: "Dubai",
    gid: 292223,
    demM: 24,
    coastKm: 13,
    climate: "BWh",
    landform: LANDFORM.PLAINS,
    expected: TERRAIN.COAST,
    source: TERRAIN_SOURCE.COAST,
  },
  {
    name: "Kuala Lumpur",
    gid: 1735161,
    demM: 56,
    coastKm: 36.4,
    climate: "Af",
    landform: LANDFORM.MOUNTAINS,
    expected: TERRAIN.TROPICS,
    source: TERRAIN_SOURCE.CLIMATE,
  },
  {
    name: "Islamabad",
    gid: 1176615,
    demM: 579,
    coastKm: 60,
    climate: "Cwa",
    landform: LANDFORM.MOUNTAINS,
    expected: TERRAIN.GREEN,
    source: TERRAIN_SOURCE.CLIMATE,
  },
];

const inland = (over: Partial<TerrainInputs>): TerrainInputs => ({
  gid: 1,
  demM: 300,
  coastKm: 60,
  climate: "Cfb",
  landform: LANDFORM.PLAINS,
  ...over,
});

describe("classifyTerrain", () => {
  it.each(CITIES)("$name", ({ name: _name, expected, source, ...inputs }) => {
    expect(classifyTerrain(inputs)).toEqual({ terrain: expected, source });
  });

  it("puts the custom cities ahead of the sea", () => {
    expect(classifyTerrain(inland({ gid: 104515, coastKm: 1 })).terrain).toBe(TERRAIN.MAKKAH);
  });

  it("puts the sea ahead of a mountain landform", () => {
    const highShore = inland({ coastKm: 3, demM: 2500, landform: LANDFORM.MOUNTAINS });
    expect(classifyTerrain(highShore).terrain).toBe(TERRAIN.COAST);
  });

  describe("the coast cut-off", () => {
    it("counts a city at the cut-off as coast", () => {
      const terrain = classifyTerrain(inland({ coastKm: TERRAIN_RULE.COAST_KM })).terrain;
      expect(terrain).toBe(TERRAIN.COAST);
    });

    it("leaves a city just past it to the climate", () => {
      const terrain = classifyTerrain(inland({ coastKm: TERRAIN_RULE.COAST_KM + 0.01 })).terrain;
      expect(terrain).toBe(TERRAIN.GREEN);
    });
  });

  describe("the height cut-off, where the landform has no value", () => {
    it("counts a city at the cut-off as mountains", () => {
      const at = inland({ landform: null, demM: TERRAIN_RULE.HEIGHT_ONLY_M });
      expect(classifyTerrain(at)).toEqual({
        terrain: TERRAIN.MOUNTAINS,
        source: TERRAIN_SOURCE.HEIGHT,
      });
    });

    it("leaves a city a metre lower to the climate", () => {
      const below = inland({ landform: null, demM: TERRAIN_RULE.HEIGHT_ONLY_M - 1 });
      expect(classifyTerrain(below).terrain).toBe(TERRAIN.GREEN);
    });

    it("does not apply where the landform has a value", () => {
      const plains = inland({ landform: LANDFORM.PLAINS, demM: 3000 });
      expect(classifyTerrain(plains).terrain).toBe(TERRAIN.GREEN);
    });
  });

  describe("the floors on the landform", () => {
    it("takes mountain land at its floor", () => {
      const at = inland({ landform: LANDFORM.MOUNTAINS, demM: TERRAIN_RULE.MOUNTAIN_LAND_M });
      expect(classifyTerrain(at).terrain).toBe(TERRAIN.MOUNTAINS);
    });

    it("leaves a foothill city below the floor to the climate", () => {
      const below = inland({
        landform: LANDFORM.MOUNTAINS,
        demM: TERRAIN_RULE.MOUNTAIN_LAND_M - 1,
      });
      expect(classifyTerrain(below).terrain).toBe(TERRAIN.GREEN);
    });

    it("takes a tableland at its floor", () => {
      const at = inland({ landform: LANDFORM.TABLELANDS, demM: TERRAIN_RULE.TABLELAND_M });
      expect(classifyTerrain(at).terrain).toBe(TERRAIN.MOUNTAINS);
    });

    it("leaves a lower tableland to the climate", () => {
      const below = inland({ landform: LANDFORM.TABLELANDS, demM: TERRAIN_RULE.TABLELAND_M - 1 });
      expect(classifyTerrain(below).terrain).toBe(TERRAIN.GREEN);
    });

    it("never takes hills or plains", () => {
      expect(classifyTerrain(inland({ landform: LANDFORM.HILLS, demM: 4000 })).terrain).toBe(
        TERRAIN.GREEN
      );
    });
  });

  describe("a source with no value", () => {
    it("reads a missing height as below every floor", () => {
      const noHeight = inland({ landform: LANDFORM.MOUNTAINS, demM: null });
      expect(classifyTerrain(noHeight).terrain).toBe(TERRAIN.GREEN);
    });

    it("reads a missing sea distance as inland", () => {
      expect(classifyTerrain(inland({ coastKm: null })).terrain).toBe(TERRAIN.GREEN);
    });

    it("falls back to the height alone without a landform", () => {
      const high = inland({ landform: null, demM: 2000, climate: "BWh" });
      expect(classifyTerrain(high).terrain).toBe(TERRAIN.MOUNTAINS);
    });

    it("leaves the terrain unknown when the climate decides and has no value", () => {
      expect(classifyTerrain(inland({ climate: null }))).toEqual({
        terrain: null,
        source: TERRAIN_SOURCE.NONE,
      });
    });

    it("still finds the sea without a climate", () => {
      expect(classifyTerrain(inland({ climate: null, coastKm: 2 })).terrain).toBe(TERRAIN.COAST);
    });
  });
});

describe("climateTerrain", () => {
  it.each([
    ["Af", TERRAIN.TROPICS],
    ["Am", TERRAIN.TROPICS],
    ["Aw", TERRAIN.TROPICS],
    ["BWh", TERRAIN.DESERT],
    ["BWk", TERRAIN.DESERT],
    ["BSk", TERRAIN.DESERT],
    ["BSh", TERRAIN.GREEN],
    ["Csa", TERRAIN.GREEN],
    ["Cfb", TERRAIN.GREEN],
    ["Cwc", TERRAIN.GREEN],
    ["Dfa", TERRAIN.GREEN],
    ["Dsa", TERRAIN.GREEN],
    ["Dwa", TERRAIN.GREEN],
    ["Dfb", TERRAIN.SNOW],
    ["Dsd", TERRAIN.SNOW],
    ["Dwc", TERRAIN.SNOW],
    ["ET", TERRAIN.SNOW],
    ["EF", TERRAIN.SNOW],
  ] as const)("%s", (code, terrain) => {
    expect(climateTerrain(code)).toBe(terrain);
  });
});

describe("koppenCode", () => {
  it("reads the map's numbers as Beck et al.'s legend", () => {
    expect(koppenCode(1)).toBe("Af");
    expect(koppenCode(4)).toBe("BWh");
    expect(koppenCode(26)).toBe("Dfb");
    expect(koppenCode(30)).toBe("EF");
  });

  it("has no class for the sea or out-of-range values", () => {
    expect(koppenCode(0)).toBeNull();
    expect(koppenCode(31)).toBeNull();
  });
});
