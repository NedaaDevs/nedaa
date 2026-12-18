import { useCallback, useEffect, useState } from "react";

import { QURAN_DB_GATE_DELAY_MS } from "@/constants/DB";
import { QuranDbReadyState } from "@/enums/quran";
import { useDelayedFlag } from "@/hooks/useDelayedFlag";
import { QuranContentDB } from "@/services/quran-content-db";

export const useQuranContentDbReady = () => {
  // Reuse an open connection, including one from the installed-only startup probe.
  const [state, setState] = useState<QuranDbReadyState>(() =>
    QuranContentDB.isContentDbReady() ? QuranDbReadyState.READY : QuranDbReadyState.LOADING
  );
  const [requiresDownload, setRequiresDownload] = useState(false);
  const [attempt, setAttempt] = useState(0);

  const loading = state === QuranDbReadyState.LOADING;
  const initialLoadingElapsed = useDelayedFlag(loading && attempt === 0, QURAN_DB_GATE_DELAY_MS);
  const showLoading = loading && (attempt > 0 || initialLoadingElapsed);

  useEffect(() => {
    let cancelled = false;
    const unsubscribe = QuranContentDB.subscribeToBlockingDownload(() => {
      setRequiresDownload(true);
    });
    // A failed open clears the cached promise so retry can open again.
    QuranContentDB.openQuranDb()
      .then(() => !cancelled && setState(QuranDbReadyState.READY))
      .catch(() => !cancelled && setState(QuranDbReadyState.ERROR));
    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [attempt]);

  const retry = useCallback(() => {
    setRequiresDownload(false);
    setState(QuranDbReadyState.LOADING);
    setAttempt((n) => n + 1);
  }, []);

  return {
    state,
    requiresDownload,
    showGate: state === QuranDbReadyState.ERROR || showLoading,
    retry,
  };
};
