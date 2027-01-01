import { describe, expect, test } from "bun:test";
import path from "node:path";
import { certDigestsIn, checkReleaseCert } from "./check-release-cert.ts";

const CERT = "ab".repeat(32);
const OTHER_CERT = "cd".repeat(32);
const COLON_CERT = "AB:".repeat(31) + "AB";

const signerBlock = (prefix: string, digest: string): string =>
  [
    `${prefix} certificate DN: CN=Example`,
    `${prefix} certificate SHA-256 digest: ${digest}`,
    `${prefix} certificate SHA-1 digest: ${"12".repeat(20)}`,
    `${prefix} certificate MD5 digest: ${"34".repeat(16)}`,
  ].join("\n");

const WARNING = "WARNING: META-INF/NOTICE.md not protected by signature.";

// build-tools 36 numbers the signers; 37 names the signature scheme.
const NUMBERED = `${signerBlock("Signer #1", CERT)}\n${WARNING}\n`;
const BY_SCHEME = `${signerBlock("V2 Signer:", CERT)}\n${signerBlock("V3 Signer:", CERT)}\n`;
const TWO_SIGNERS = `${signerBlock("Signer #1", CERT)}\n${signerBlock("Signer #2", OTHER_CERT)}\n`;

describe("certDigestsIn", () => {
  test("reads only the SHA-256 digest", () => {
    expect(certDigestsIn(NUMBERED)).toEqual([CERT]);
  });

  test("counts one certificate once across signature schemes", () => {
    expect(certDigestsIn(BY_SCHEME)).toEqual([CERT]);
  });

  test("keeps every distinct signer", () => {
    expect(certDigestsIn(TWO_SIGNERS)).toEqual([CERT, OTHER_CERT]);
  });
});

describe("checkReleaseCert", () => {
  test.each([CERT, CERT.toUpperCase(), COLON_CERT, ` ${CERT}\n`])("accepts the pin %j", (pin) => {
    expect(checkReleaseCert(NUMBERED, pin)).toBe(CERT);
  });

  test("rejects another certificate", () => {
    expect(() => checkReleaseCert(NUMBERED, OTHER_CERT)).toThrow("does not match");
  });

  test.each([undefined, "", "  "])("rejects the empty pin %j", (pin) => {
    expect(() => checkReleaseCert(NUMBERED, pin)).toThrow("RELEASE_CERT_SHA256 is not set");
  });

  test.each(["ab", "12".repeat(20), "zz".repeat(32)])("rejects the malformed pin %j", (pin) => {
    expect(() => checkReleaseCert(NUMBERED, pin)).toThrow("not a SHA-256");
  });

  test.each([CERT, OTHER_CERT])("rejects two signers when the pin is %j", (pin) => {
    expect(() => checkReleaseCert(TWO_SIGNERS, pin)).toThrow("found 2");
  });

  test.each(["", "DOES NOT VERIFY\nERROR: Missing META-INF/MANIFEST.MF"])(
    "rejects output with no certificate: %j",
    (output) => {
      expect(() => checkReleaseCert(output, CERT)).toThrow("found 0");
    }
  );
});

describe("command line", () => {
  const run = (output: string, pin: string) =>
    Bun.spawnSync([process.execPath, path.join(import.meta.dir, "check-release-cert.ts")], {
      stdin: Buffer.from(output),
      env: { ...process.env, RELEASE_CERT_SHA256: pin },
    });

  test("exits 0 on a match", () => {
    expect(run(NUMBERED, CERT).exitCode).toBe(0);
  });

  test.each([OTHER_CERT, ""])("exits 1 for the pin %j", (pin) => {
    const result = run(NUMBERED, pin);
    expect(result.exitCode).toBe(1);
    expect(result.stdout.toString()).toStartWith("::error::");
  });
});
