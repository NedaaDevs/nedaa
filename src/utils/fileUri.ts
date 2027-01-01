const FILE_SCHEME = "file://";

/** expo-sqlite gives a plain path on Android; expo-file-system rejects a path with no scheme. */
export const toFileUri = (path: string): string =>
  path.startsWith(FILE_SCHEME) ? path : `${FILE_SCHEME}${path}`;
