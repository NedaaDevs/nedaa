import type { DownloadProgress } from "expo-file-system";

// expo-file-system types these counts as number, but iOS sends Int64 values
// that reach JS as BigInt. Every download callback reads them through here.
export type NativeDownloadProgress = { [K in keyof DownloadProgress]: number | bigint };

// `total` is null when the size is unknown: 0, or -1 for no Content-Length.
export type ByteProgress = { written: number; total: number | null };

// Number() keeps counts past MAX_SAFE_INTEGER to about 1 part in 2^53,
// far below one percent of progress.
const toBytes = (count: number | bigint): number => Number(count);

export const readDownloadProgress = ({
  bytesWritten,
  totalBytes,
}: NativeDownloadProgress): ByteProgress => {
  const total = toBytes(totalBytes);
  return { written: toBytes(bytesWritten), total: total > 0 ? total : null };
};

// The share written, or null while the total is unknown.
export const downloadFraction = (
  written: number | bigint,
  total: number | bigint
): number | null => {
  const progress = readDownloadProgress({ bytesWritten: written, totalBytes: total });
  return progress.total === null ? null : progress.written / progress.total;
};
