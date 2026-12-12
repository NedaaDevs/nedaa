import { createContext, type ReactNode } from "react";

/** The height of the status bar a screen draws under; null when padded. */
export const UnderStatusBarContext = createContext<number | null>(null);

/** Content below a fixed bar, which keeps it clear of the status bar. */
export const BelowFixedBar = ({ children }: { children: ReactNode }) => (
  <UnderStatusBarContext value={null}>{children}</UnderStatusBarContext>
);
