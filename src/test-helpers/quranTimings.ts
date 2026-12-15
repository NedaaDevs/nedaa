import { QURAN_GRANULARITY, type AyahSegmentMap, type QuranRecitation } from "@/types/quran-audio";

/** An ayah-granular recitation with word timings, for tests. */
export const timedRecitation = (id: string): QuranRecitation => ({
  id,
  style: "Murattal",
  riwayah: "hafs",
  granularity: QURAN_GRANULARITY.AYAH,
  basePath: `audio/${id}/`,
  fileFormat: "mp3",
  ayahCount: 6236,
  bytesApprox: 0,
  published: true,
  timings: { url: `${id}.json`, version: "1", bytes: 0 },
});

// The real timings loader caches `map`; the test mocks the manifest service.
export const answerTimingsFetch = (map: AyahSegmentMap) => {
  global.fetch = jest.fn().mockResolvedValue({ ok: true, status: 200, json: async () => map });
};
