import { useBigSkyRoom } from "@/hooks/useBigSky";
import { usePaneLayout } from "@/hooks/usePaneLayout";
import { qadaLarge, showsQadaLedger, type QadaLarge } from "@/utils/qadaLarge";

/** The Qada home's large layout for the window and the digits it draws, or null. */
export const useQadaLarge = (digits?: number): QadaLarge | null =>
  qadaLarge(useBigSkyRoom(), digits);

/** Whether the Qada tab has room for the ledger in this window. */
export const useQadaLedgerFits = (): boolean => showsQadaLedger(usePaneLayout(), useQadaLarge());
