import type { File } from "expo-file-system";

type WriteContent = Parameters<File["write"]>[0];
type WriteOptions = Parameters<File["write"]>[1];

// expo-file-system 58 adds a blocking writeSync; on 57, write blocks.
type WritableFile = {
  write: (content: WriteContent, options?: WriteOptions) => unknown;
  writeSync?: (content: WriteContent, options?: WriteOptions) => void;
};

const writeBlocking = (file: WritableFile, content: WriteContent, options?: WriteOptions): void => {
  if (file.writeSync) file.writeSync(content, options);
  else void file.write(content, options);
};

/** Writes `content` to `file` in place of what it held, and returns after the write completes. */
export const writeFileSync = (file: WritableFile, content: WriteContent): void => {
  writeBlocking(file, content);
};

/** Adds `content` to the end of `file`, and returns after the write completes. */
export const appendFileSync = (file: WritableFile, content: WriteContent): void => {
  writeBlocking(file, content, { append: true });
};
