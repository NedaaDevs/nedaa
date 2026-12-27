import { Directory, DownloadTask, File, Paths } from "expo-file-system";
import type { DownloadPauseState, DownloadTaskOptions } from "expo-file-system";
import { unzip } from "react-native-zip-archive";

import type { EngineIo } from "@/services/quran-engine/engineData";
import { downloadFraction } from "@/utils/downloadProgress";
import { getUserAgent } from "@/utils/userAgent";
import { writeFileSync } from "@/utils/writeFileSync";

const trimSlash = (uri: string) => uri.replace(/\/$/, "");

// EngineIo on expo-file-system: File.digest is native (SDK 58).
export const expoEngineIo: EngineIo = {
  documentDir: trimSlash(Paths.document.uri),
  cacheDir: trimSlash(Paths.cache.uri),
  exists: (uri) => Paths.info(uri).exists,
  size: (uri) => {
    const file = new File(uri);
    return file.exists ? Number(file.size) : 0;
  },
  digest: (uri) => new File(uri).digest("SHA-256"),
  readText: (uri) => {
    const file = new File(uri);
    return file.exists ? file.textSync() : null;
  },
  writeText: (uri, text) => {
    const file = new File(uri);
    if (file.exists) file.delete();
    file.create({ intermediates: true });
    writeFileSync(file, text);
  },
  remove: (uri) => {
    const info = Paths.info(uri);
    if (!info.exists) return;
    if (info.isDirectory) new Directory(uri).delete();
    else new File(uri).delete();
  },
  // Moves with overwrite delete the target first on iOS and Android
  // (FileSystemPath.swift move, CopyMoveStrategy.kt prepareAsDestination).
  move: (from, to) => new File(from).moveSync(new File(to), { overwrite: true }),
  // Directory.rename copies an empty folder below Android 8. A move to a free
  // name is one rename on iOS and Android (CopyMoveStrategy.kt tryNativeMove);
  // onto a folder that exists it lands inside, so a taken name throws here.
  renameFolder: (uri, name) => {
    const to = `${uri.slice(0, uri.lastIndexOf("/"))}/${name}`;
    if (Paths.info(to).exists) throw new Error(`Folder name in use: ${name}`);
    new Directory(uri).moveSync(new Directory(to));
  },
  listFolders: (uri) => {
    const dir = new Directory(uri);
    if (!dir.exists) return [];
    return dir.list().flatMap((entry) => (entry instanceof Directory ? [entry.name] : []));
  },
  listFiles: (uri) => {
    const dir = new Directory(uri);
    if (!dir.exists) return [];
    return dir.list().flatMap((entry) => (entry instanceof File ? [entry.name] : []));
  },
  download: ({ url, dest, resumeState, onProgress }) => {
    const options: DownloadTaskOptions = {
      headers: { "User-Agent": getUserAgent() },
      onProgress: ({ bytesWritten, totalBytes }) => {
        onProgress(downloadFraction(bytesWritten, totalBytes), bytesWritten);
      },
    };
    const fresh = () => {
      const target = new File(dest);
      if (target.exists) target.delete();
      return new DownloadTask(url, target, options);
    };
    const run = async (): Promise<string | null> => {
      let task: DownloadTask;
      let file: File | null;
      if (resumeState) {
        try {
          task = DownloadTask.fromSavable(JSON.parse(resumeState) as DownloadPauseState, options);
          handle.task = task;
          file = await task.resumeAsync();
        } catch {
          // Paused: keep the partial file. A stale state starts over, empty.
          if (handle.paused) return resumeState;
          onProgress(null, 0);
          task = fresh();
          handle.task = task;
          file = await task.downloadAsync();
        }
      } else {
        task = fresh();
        handle.task = task;
        file = await task.downloadAsync();
      }
      return file === null ? JSON.stringify(task.savable()) : null;
    };
    const handle: { task: DownloadTask | null; paused: boolean } = { task: null, paused: false };
    const pause = () => {
      handle.paused = true;
      handle.task?.pause();
    };
    return { done: run(), pause };
  },
  unzip: async (zip, dir) => {
    const target = new Directory(dir);
    if (!target.exists) target.create({ intermediates: true });
    await unzip(zip, dir);
  },
};
