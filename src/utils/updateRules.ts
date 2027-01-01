import { NO_RELEASE_CODE, REPOSITORY_URL, UPDATE_CHECK_GAP_MS } from "@/constants/UpdateCheck";

export type Release = {
  /** As X.Y.Z, without the tag's v. */
  readonly version: string;
  readonly url: string;
};

const VERSION = /^v?(\d{1,6})\.(\d{1,6})\.(\d{1,6})$/;
// Path parts that can't climb out of the repository or carry a query.
const PAGE_PATH = /^[\w-][\w.-]*(?:\/[\w-][\w.-]*)*$/;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

const versionParts = (version: string): readonly number[] | null =>
  VERSION.exec(version)?.slice(1).map(Number) ?? null;

/** Whether the text is a version the app can compare. */
export const isVersion = (value: unknown): value is string =>
  typeof value === "string" && VERSION.test(value);

/** Compares part by part as numbers; false when either can't be read. */
export const isNewerVersion = (candidate: string, current: string): boolean => {
  const next = versionParts(candidate);
  const now = versionParts(current);
  if (!next || !now) return false;
  const changed = next.findIndex((part, index) => part !== now[index]);
  return changed !== -1 && next[changed] > now[changed];
};

/** A last check in the future means the clock moved, so it counts as due. */
export const isCheckDue = (lastCheckedAt: number | null, now: number): boolean =>
  lastCheckedAt === null || lastCheckedAt > now || now - lastCheckedAt >= UPDATE_CHECK_GAP_MS;

export const isReleasePage = (url: unknown): url is string =>
  typeof url === "string" &&
  url.startsWith(REPOSITORY_URL) &&
  PAGE_PATH.test(url.slice(REPOSITORY_URL.length));

/** Whether a 404 body says that no release is out. */
export const saysNoRelease = (body: unknown): boolean =>
  isRecord(body) && body.code === NO_RELEASE_CODE;

/** A release from the server or from storage; null for other shapes. */
export const readRelease = (value: unknown): Release | null =>
  isRecord(value) && isVersion(value.version) && isReleasePage(value.url)
    ? { version: value.version.replace(/^v/, ""), url: value.url }
    : null;

type Notice = {
  installed: string;
  latest: Release | null;
  dismissedVersion: string | null;
  autoCheck: boolean;
};

/** Whether the app brings up the latest release without being asked. */
export const shouldShowUpdate = ({
  installed,
  latest,
  dismissedVersion,
  autoCheck,
}: Notice): boolean =>
  autoCheck &&
  latest !== null &&
  isNewerVersion(latest.version, installed) &&
  (dismissedVersion === null || isNewerVersion(latest.version, dismissedVersion));
