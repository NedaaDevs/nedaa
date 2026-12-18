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
  const [attempt, setAttempt] = useState(0);

  const loading = state === QuranDbReadyState.LOADING;
  const initialLoadingElapsed = useDelayedFlag(loading && attempt === 0, QURAN_DB_GATE_DELAY_MS);
  const showLoading = loading && (attempt > 0 || initialLoadingElapsed);

  useEffect(() => {
    let cancelled = false;
    // A failed open clears the cached promise so retry can open again.
    QuranContentDB.openQuranDb()
      .then(() => !cancelled && setState(QuranDbReadyState.READY))
      .catch(() => !cancelled && setState(QuranDbReadyState.ERROR));
    return () => {
      cancelled = true;
    };
  }, [attempt]);

  const retry = useCallback(() => {
    setState(QuranDbReadyState.LOADING);
    setAttempt((n) => n + 1);
  }, []);

  return { state, showGate: state === QuranDbReadyState.ERROR || showLoading, retry };
};
