import i18n from "@/localization/i18n";
import { MAX_SAVED_LOCATION_AGE_MS } from "@/utils/compass";
import { qiblaBearingText } from "@/utils/qiblaDegrees";
import { knownQiblaBearing } from "@/utils/qiblaPlace";

const NOW = Date.parse("2027-04-22T09:00:00Z");
const RIYADH = { latitude: 24.7136, longitude: 46.6753 };
const LONDON = { latitude: 51.5074, longitude: -0.1278 };
const fixAt = (point: typeof RIYADH, age = 0) => ({
  ...point,
  accuracyMeters: 10,
  altitude: null,
  timestamp: NOW - age,
});

describe("knownQiblaBearing", () => {
  it("reads the Qibla screen's saved fix before the app's place", () => {
    const bearing = knownQiblaBearing({
      saved: fixAt(LONDON),
      place: { ...RIYADH, accuracy: null },
      now: NOW,
    });
    expect(Math.round(bearing ?? 0)).toBe(119);
  });

  it("reads the app's place once the saved fix is too old", () => {
    const bearing = knownQiblaBearing({
      saved: fixAt(LONDON, MAX_SAVED_LOCATION_AGE_MS + 1),
      place: { ...RIYADH, accuracy: null },
      now: NOW,
    });
    expect(Math.round(bearing ?? 0)).toBe(244);
  });

  it("knows none without a place", () => {
    expect(knownQiblaBearing({ saved: null, place: null, now: NOW })).toBeNull();
  });

  it("gives none where the place is too rough for a bearing", () => {
    const makkah = { latitude: 21.43, longitude: 39.83, accuracy: null };
    expect(knownQiblaBearing({ saved: null, place: makkah, now: NOW })).toBeNull();
  });
});

describe("qiblaBearingText", () => {
  it("writes whole degrees with the compass point", () => {
    const { degrees, text } = qiblaBearingText(243.6, i18n.t);
    expect(degrees).toBe(244);
    expect(text).toMatch(/244°.* SW$/);
  });

  it("turns a full circle back to zero", () => {
    expect(qiblaBearingText(359.7, i18n.t).degrees).toBe(0);
  });
});
