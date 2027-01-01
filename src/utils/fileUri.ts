const FILE_SCHEME = "file://";

/** expo-sqlite gives a plain path on Android; expo-file-system takes only a file:// address. */
export const toFileUri = (path: string): string =>
  path.startsWith(FILE_SCHEME) ? path : `${FILE_SCHEME}${path}`;
