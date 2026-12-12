import { create } from "zustand";
import { devtools } from "zustand/middleware";

// Services
import { downloadCitiesPack } from "@/services/cities-download";
import { getPackVersion, isFullPackInstalled, invalidateCitiesDb } from "@/services/cities-db";
import { isPackOlder } from "@/services/citiesDbStrategy";

// Constants
import { CITIES_PACK_VERSION } from "@/constants/Cities";

// Utils
import { AppLogger } from "@/utils/appLogger";
import { errorText } from "@/utils/errorText";

const log = AppLogger.create("location");

export type CitiesPackStore = {
  isInstalled: boolean;
  /** The installed full list predates this app's, so an update is offered. */
  isOutdated: boolean;
  isDownloading: boolean;
  receivedBytes: number;
  totalBytes: number;
  error: string | null;
  refreshInstalled: () => Promise<void>;
  download: () => Promise<void>;
  cancel: () => void;
};

let controller: AbortController | null = null;
// Counts installs, so a version read begun before one is dropped.
let installs = 0;

export const useCitiesPackStore = create<CitiesPackStore>()(
  devtools(
    (set, get) => ({
      isInstalled: false,
      isOutdated: false,
      isDownloading: false,
      receivedBytes: 0,
      totalBytes: 0,
      error: null,

      refreshInstalled: async () => {
        const isInstalled = isFullPackInstalled();
        set(isInstalled ? { isInstalled } : { isInstalled, isOutdated: false });
        // A running download settles the version itself.
        if (!isInstalled || get().isDownloading) return;
        const begun = installs;
        try {
          const version = await getPackVersion();
          if (begun === installs) set({ isOutdated: isPackOlder(version, CITIES_PACK_VERSION) });
        } catch (error) {
          // An unread version offers nothing; the list it has keeps working.
          log.w("CitiesDB", `pack version unread: ${errorText(error)}`);
        }
      },

      download: async () => {
        if (get().isDownloading) return;

        const own = new AbortController();
        controller = own;
        set({ isDownloading: true, error: null, receivedBytes: 0, totalBytes: 0 });

        try {
          await downloadCitiesPack({
            signal: own.signal,
            // A cancelled task's late event leaves a newer download's meter.
            onProgress: ({ receivedBytes, totalBytes }) => {
              if (!own.signal.aborted) set({ receivedBytes, totalBytes });
            },
          });

          // The open connection still points at the seed until it is dropped. The
          // download already released it before installing; this covers the case where
          // it was reopened while the download ran.
          installs += 1;
          await invalidateCitiesDb();
          const isInstalled = isFullPackInstalled();
          // The list just installed is this app's own version.
          const installed = { isInstalled, isOutdated: false };
          // A cancel after the install leaves a newer download's flag.
          set(own.signal.aborted ? installed : { ...installed, isDownloading: false });
        } catch (error) {
          // A failed install leaves the old pack or none; trust the disk.
          const isInstalled = isFullPackInstalled();
          const onDisk = isInstalled ? { isInstalled } : { isInstalled, isOutdated: false };
          // A cancel rejects the task; it returns to the offer, not a failure.
          if (own.signal.aborted) {
            set(onDisk);
            return;
          }
          const message = errorText(error);
          log.w("CitiesDB", `full pack download failed: ${message}`);
          // The bundled seed stays usable, so a failure never blocks picking a city.
          set({ ...onDisk, isDownloading: false, error: message });
        } finally {
          // A cancelled task settling late keeps a newer download's controller.
          if (controller === own) controller = null;
        }
      },

      cancel: () => {
        controller?.abort();
        set({ isDownloading: false });
      },
    }),
    { name: "CitiesPackStore" }
  )
);

export default useCitiesPackStore;
