import type { EngineReaderBodyProps } from "@/components/quran/engine/EngineReaderBody";

type EngineReaderProps = EngineReaderBodyProps & {
  // Off: today's reader, untouched.
  enabled: boolean;
};

type BodyModule = typeof import("@/components/quran/engine/EngineReaderBody");

// Engine pages in developer builds when switched on; today's reader otherwise.
// The engine reaches native code as it loads, so Release never requires it.
const EngineReader = ({ enabled, children, ...props }: EngineReaderProps) => {
  if (!__DEV__ || !enabled) return <>{children}</>;
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { default: Body } = require("@/components/quran/engine/EngineReaderBody") as BodyModule;
  return <Body {...props}>{children}</Body>;
};

export default EngineReader;
