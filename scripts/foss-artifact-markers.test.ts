import { describe, expect, test } from "bun:test";
import {
  findFossDexViolations,
  findFossEntryViolations,
  findFossRawViolations,
} from "./foss-artifact-markers.ts";
import { BANNED_MARKERS, findDexViolations } from "./hms-artifact-markers.ts";

const HEADER_SIZE = 0x70;
const CONSCRYPT_PROBE = "com.google.android.gms.org.conscrypt";

// Header plus string_ids and string_data, the only sections the scan reads.
const buildDex = (strings: string[]): Uint8Array => {
  const encoder = new TextEncoder();
  const idsOffset = HEADER_SIZE;
  const data = strings.map((value) => {
    const bytes = encoder.encode(value);
    return Uint8Array.from([value.length, ...bytes, 0]);
  });
  const dataStart = idsOffset + strings.length * 4;
  const total = dataStart + data.reduce((sum, item) => sum + item.length, 0);
  const dex = new Uint8Array(total);
  const view = new DataView(dex.buffer);
  dex.set(encoder.encode("dex\n035\0"));
  view.setUint32(0x38, strings.length, true);
  view.setUint32(0x3c, idsOffset, true);
  let cursor = dataStart;
  data.forEach((item, index) => {
    view.setUint32(idsOffset + index * 4, cursor, true);
    dex.set(item, cursor);
    cursor += item.length;
  });
  return dex;
};

const utf16 = (text: string): Uint8Array =>
  Uint8Array.from([...text].flatMap((char) => [char.charCodeAt(0), 0]));

describe("foss DEX scan", () => {
  test("bans everything the HMS scan bans", () => {
    for (const marker of BANNED_MARKERS) {
      const dex = buildDex([`x.${marker}.y`]);
      expect(findFossDexViolations(dex)).toEqual(findDexViolations(dex));
      expect(findFossDexViolations(dex)).toContain(marker);
    }
  });

  test.each([
    "Lcom/huawei/hms/location/LocationServices;",
    "com.huawei.agconnect.core",
    "Lcom/android/installreferrer/api/InstallReferrerClientImpl;",
    "com.google.android.finsky.externalreferrer.IGetInstallReferrerService",
    "Lcom/huawei/systemmanager/Startup;",
    "com.google.mlkit.vision.barcode",
  ])("bans %s", (name) => {
    expect(findFossDexViolations(buildDex([name]))).toHaveLength(1);
  });

  test.each([
    "Lcom/android/installreferrer/api/InstallReferrerClient;",
    "com.huawei.systemmanager.optimize.process.ProtectActivity",
  ])("passes the name-only reference %s", (name) => {
    expect(findFossDexViolations(buildDex([name]))).toEqual([]);
  });

  test("passes OkHttp's Conscrypt probe and plain code", () => {
    const dex = buildDex([CONSCRYPT_PROBE, "Landroid/location/LocationManager;", "huawei"]);
    expect(findFossDexViolations(dex)).toEqual([]);
  });
});

describe("foss manifest scan", () => {
  test("finds a marker stored as UTF-8 or as UTF-16", () => {
    const name = "com.google.android.gms.metadata.ModuleDependencies";
    expect(findFossRawViolations(new TextEncoder().encode(name))).toContain(
      "com.google.android.gms"
    );
    expect(findFossRawViolations(utf16(name))).toContain("com.google.android.gms");
  });

  test("catches a Huawei launcher badge permission", () => {
    const name = "com.huawei.android.launcher.permission.CHANGE_BADGE";
    expect(findFossRawViolations(utf16(name))).toContain("com.huawei");
  });

  test("passes a manifest with platform names only", () => {
    expect(findFossRawViolations(utf16("android.permission.ACCESS_FINE_LOCATION"))).toEqual([]);
  });
});

describe("foss entry names", () => {
  test("flags vendor library files and passes the rest", () => {
    const entries = [
      "classes.dex",
      "META-INF/com.google.android.gms_play-services-basement.version",
      "firebase-messaging.properties",
      "assets/agconnect-services.json",
      "lib/arm64-v8a/libhermes.so",
    ];
    expect(findFossEntryViolations(entries)).toEqual(entries.slice(1, 4));
  });

  test("flags a banned package in an entry name", () => {
    const entries = ["assets/com.google.mlkit.json", "META-INF/com.google.android.gms.version"];
    expect(findFossEntryViolations(entries)).toEqual(entries);
  });
});
