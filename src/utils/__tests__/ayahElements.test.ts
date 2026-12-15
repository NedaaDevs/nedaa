import {
  AYAH_ELEMENT_KIND,
  ayahElementId,
  ayahElements,
  ayahFrames,
  ayahWords,
  unionFrame,
  type Frame,
  type PageAyah,
} from "@/utils/ayahElements";

const box = (x0: number, y0: number, x1: number, y1: number) => ({ x0, y0, x1, y1 });

describe("unionFrame", () => {
  it("holds every box of an ayah that runs over two lines", () => {
    expect(unionFrame([box(200, 10, 380, 40), box(20, 50, 300, 80)])).toEqual({
      x: 20,
      y: 10,
      w: 360,
      h: 70,
    });
  });

  it("skips words the engine has no box for, and is null with none", () => {
    expect(unionFrame([null, box(0, 0, 10, 10)])).toEqual({ x: 0, y: 0, w: 10, h: 10 });
    expect(unionFrame([null])).toBeNull();
    expect(unionFrame([])).toBeNull();
  });
});

describe("ayahWords", () => {
  it("joins an ayah's rows, one per line piece, into one ayah with its words in order", () => {
    const rows = [
      { surah: 19, ayah: 65, firstWord: 0, nWords: 2 },
      { surah: 19, ayah: 66, firstWord: 4, nWords: 1 },
      { surah: 19, ayah: 65, firstWord: 2, nWords: 2 },
    ];
    const joined = [
      { surah: 19, ayah: 65, words: [0, 1, 2, 3] },
      { surah: 19, ayah: 66, words: [4] },
    ];
    expect(ayahWords(rows)).toEqual(joined);
    expect(ayahWords([...rows].reverse())).toEqual(joined);
  });

  it("keeps two surahs' ayahs of one number apart", () => {
    const rows = [
      { surah: 113, ayah: 1, firstWord: 0, nWords: 1 },
      { surah: 114, ayah: 1, firstWord: 1, nWords: 1 },
    ];
    expect(ayahWords(rows)).toHaveLength(2);
  });
});

describe("ayahFrames", () => {
  // Four lines of a page, read right to left.
  const LINE = [10, 50, 90, 130];
  const word = (line: number, x0: number, x1: number) => box(x0, LINE[line], x1, LINE[line] + 30);
  // A screen reader's touch finds the last element mounted under the finger.
  const hit = (frames: (Frame | null)[], x: number, y: number) =>
    frames.findLastIndex((f) => !!f && x >= f.x && x < f.x + f.w && y >= f.y && y < f.y + f.h);
  const overlap = (a: Frame, b: Frame) =>
    a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

  // A short ayah ends line 1's right half; the next runs on to line 3.
  const shortThenLong: PageAyah[] = [
    { surah: 2, ayah: 5, boxes: [word(1, 250, 380)] },
    { surah: 2, ayah: 6, boxes: [word(1, 20, 240), word(2, 20, 380), word(3, 20, 380)] },
  ];

  it("leaves a short ayah reachable beside a long one sharing its line", () => {
    const covered = unionFrame(shortThenLong[1].boxes);
    expect(covered && hit([unionFrame(shortThenLong[0].boxes), covered], 300, 60)).toBe(1);

    const frames = ayahFrames(shortThenLong);
    expect(hit(frames, 300, 60)).toBe(0);
    expect(hit(frames, 200, 100)).toBe(1);
    expect(hit(frames, 200, 140)).toBe(1);
  });

  it("frames a long ayah by the lines it has to itself", () => {
    expect(ayahFrames(shortThenLong)[1]).toEqual({ x: 20, y: 90, w: 360, h: 70 });
  });

  it("frames an ayah with no line of its own by its words on its first line", () => {
    const sharing: PageAyah[] = [
      { surah: 2, ayah: 7, boxes: [word(0, 20, 200)] },
      { surah: 2, ayah: 8, boxes: [word(0, 210, 380)] },
      { surah: 2, ayah: 9, boxes: [word(1, 300, 380), word(2, 20, 380)] },
      { surah: 2, ayah: 10, boxes: [word(1, 20, 290), word(3, 20, 100)] },
    ];
    expect(ayahFrames(sharing)[0]).toEqual({ x: 20, y: 10, w: 180, h: 30 });
    expect(ayahFrames(sharing)[1]).toEqual({ x: 210, y: 10, w: 170, h: 30 });
  });

  it.each([
    ["a short ayah, then a long one", shortThenLong],
    [
      "two long ayahs sharing a line",
      [
        { surah: 3, ayah: 1, boxes: [word(0, 20, 380), word(1, 200, 380)] },
        { surah: 3, ayah: 2, boxes: [word(1, 20, 190), word(2, 20, 380)] },
      ],
    ],
  ])("gives %s frames that never overlap, tops in Mushaf order", (_, ayahs) => {
    const frames = ayahFrames(ayahs).filter((f): f is Frame => f !== null);
    expect(frames).toHaveLength(ayahs.length);
    frames.forEach((a, i) => frames.slice(i + 1).forEach((b) => expect(overlap(a, b)).toBe(false)));
    const tops = frames.map((f) => f.y);
    expect(tops).toEqual([...tops].sort((a, b) => a - b));
  });

  it("is null for an ayah with no box in the view", () => {
    expect(ayahFrames([{ surah: 2, ayah: 1, boxes: [null] }])).toEqual([null]);
  });
});

describe("ayahElements", () => {
  // Page 293: Al-Kahf's last ayahs, then Maryam's name, basmalah and first ayahs.
  const ayahs: PageAyah[] = [
    { surah: 19, ayah: 2, boxes: [box(100, 300, 380, 330)] },
    { surah: 18, ayah: 110, boxes: [box(20, 10, 380, 120)] },
    { surah: 19, ayah: 1, boxes: [box(300, 260, 380, 290)] },
  ];
  const headers = [{ surah: 19, box: box(20, 160, 380, 200) }];

  it("reads in Mushaf order, whatever order the engine gives", () => {
    const order = ayahElements(293, ayahs, headers).map(({ kind, surah, ayah }) => [
      kind,
      surah,
      ayah,
    ]);
    expect(order).toEqual([
      [AYAH_ELEMENT_KIND.AYAH, 18, 110],
      [AYAH_ELEMENT_KIND.SURAH, 19, 0],
      [AYAH_ELEMENT_KIND.BASMALAH, 19, 0],
      [AYAH_ELEMENT_KIND.AYAH, 19, 1],
      [AYAH_ELEMENT_KIND.AYAH, 19, 2],
    ]);
  });

  it("puts the basmalah line under the surah's name, as tall as it", () => {
    const basmalah = ayahElements(293, ayahs, headers).find(
      (e) => e.kind === AYAH_ELEMENT_KIND.BASMALAH
    );
    expect(basmalah?.frame).toEqual({ x: 20, y: 200, w: 360, h: 40 });
  });

  it.each([1, 9])("gives surah %i no basmalah element", (surah) => {
    const kinds = ayahElements(1, [], [{ surah, box: box(0, 0, 10, 10) }]).map((e) => e.kind);
    expect(kinds).toEqual([AYAH_ELEMENT_KIND.SURAH]);
  });

  it("frames only the part of an ayah printed on this page", () => {
    // Al-Baqarah 282 runs over pages 48 and 49; page 49 has its last lines.
    const [part] = ayahElements(49, [{ surah: 2, ayah: 282, boxes: [box(20, 0, 380, 90)] }], []);
    expect(part.frame).toEqual({ x: 20, y: 0, w: 360, h: 90 });
  });

  it("leaves out an ayah with no box in the view", () => {
    expect(ayahElements(5, [{ surah: 2, ayah: 25, boxes: [null] }], [])).toEqual([]);
  });

  it("names each element by its page, so a spread's two pages never share one", () => {
    expect(ayahElementId(50, AYAH_ELEMENT_KIND.AYAH, 3, 1)).not.toBe(
      ayahElementId(51, AYAH_ELEMENT_KIND.AYAH, 3, 1)
    );
  });
});
