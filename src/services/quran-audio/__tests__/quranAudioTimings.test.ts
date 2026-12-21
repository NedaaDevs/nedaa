import { _parseTimings } from "@/services/quran-audio/quranAudioTimings";

describe("quranAudioTimings parse", () => {
  it("accepts the stripped array shape", () => {
    const map = _parseTimings({
      "1:1": [
        [1, 0, 840],
        [2, 1040, 1440],
      ],
    });
    expect(map["1:1"]).toEqual([
      [1, 0, 840],
      [2, 1040, 1440],
    ]);
  });

  it("accepts the raw QUL { segments } shape", () => {
    const map = _parseTimings({ "1:1": { segments: [[1, 0, 840]] } });
    expect(map["1:1"]).toEqual([[1, 0, 840]]);
  });

  it("drops malformed segments and skips ayahs left with none", () => {
    const map = _parseTimings({
      "1:1": [[1, 0, 840], ["x", 1, 2], [3]],
    });
    expect(map["1:1"]).toEqual([[1, 0, 840]]);
    expect(map["2:1"]).toBeUndefined();
  });

  it("orders occurrences by timestamp and keeps repeated word indices", () => {
    const map = _parseTimings({
      "2:237": [
        [2, 100, 180],
        [1, 300, 380],
        [1, 0, 80],
        [2, 400, 480],
        [3, 200, 280],
        [3, 500, 580],
      ],
    });
    expect(map["2:237"].map(([word, start]) => [word, start])).toEqual([
      [1, 0],
      [2, 100],
      [3, 200],
      [1, 300],
      [2, 400],
      [3, 500],
    ]);
  });

  // A gap-free ayah comes from the coarse aligner, repeats or not.
  it("leaves a gap-free ayah with a repeat to the verse mark", () => {
    const map = _parseTimings({
      "2:237": [
        [1, 0, 100],
        [2, 100, 200],
        [1, 200, 300],
        [2, 300, 400],
      ],
    });
    expect(map["2:237"]).toBeUndefined();
  });

  // Regression (2:58-class): the aligner leaves ~16% of ayahs with a degenerate
  // final segment — a <200ms sliver at EOF after a gap — so the last word never
  // visibly lights. The repair pulls its start back to the previous segment's end.
  it("repairs a degenerate final segment by closing the gap before it", () => {
    const map = _parseTimings({
      "2:58": [
        [19, 20200, 21480],
        [20, 23890, 23930], // 40ms sliver after a 2.4s gap
      ],
    });
    expect(map["2:58"]).toEqual([
      [19, 20200, 21480],
      [20, 21480, 23930], // start pulled back to w19's end
    ]);
  });

  it("leaves a healthy final segment untouched", () => {
    const map = _parseTimings({
      "1:1": [
        [1, 0, 840],
        [2, 1040, 1440], // 400ms — normal word, small inter-word gap
      ],
    });
    expect(map["1:1"]).toEqual([
      [1, 0, 840],
      [2, 1040, 1440],
    ]);
  });
});
