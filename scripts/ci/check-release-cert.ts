// Reads `apksigner verify --print-certs` output on stdin and compares the
// signing certificate with the RELEASE_CERT_SHA256 pin.

const CERT_DIGEST = /certificate SHA-256 digest:\s*([0-9a-f]{64})\s*$/gim;
const SHA256_HEX = /^[0-9a-f]{64}$/;

// apksigner may repeat one certificate per signature scheme.
export const certDigestsIn = (output: string): string[] => [
  ...new Set([...output.matchAll(CERT_DIGEST)].map(([, digest]) => digest.toLowerCase())),
];

// Play Console and keytool print the fingerprint as uppercase colon pairs.
export const normalizePin = (pin: string | undefined): string => {
  const normalized = (pin ?? "").replace(/[:\s]/g, "").toLowerCase();
  if (normalized === "") throw new Error("RELEASE_CERT_SHA256 is not set");
  if (!SHA256_HEX.test(normalized)) throw new Error("RELEASE_CERT_SHA256 is not a SHA-256");
  return normalized;
};

/** Returns the only signer's digest; throws when it differs from the pin. */
export const checkReleaseCert = (output: string, pin: string | undefined): string => {
  const expected = normalizePin(pin);
  const digests = certDigestsIn(output);
  if (digests.length !== 1) {
    throw new Error(`Expected one signing certificate, found ${digests.length}`);
  }
  const [actual] = digests;
  if (actual !== expected) {
    throw new Error(`Signing certificate ${actual} does not match the pin ${expected}`);
  }
  return actual;
};

if (import.meta.main) {
  try {
    const digest = checkReleaseCert(await Bun.stdin.text(), process.env.RELEASE_CERT_SHA256);
    console.log(`Signing certificate matches the pin: ${digest}`);
  } catch (error) {
    console.log(`::error::${error instanceof Error ? error.message : String(error)}`);
    process.exit(1);
  }
}
