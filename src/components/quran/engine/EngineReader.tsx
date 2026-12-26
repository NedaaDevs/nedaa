import EngineBoundary from "@/components/quran/engine/EngineBoundary";
import { PressHost } from "@/components/quran/engine/sheet/pressHost";
import type { EngineReaderBodyProps } from "@/components/quran/engine/EngineReaderBody";

type EngineReaderProps = EngineReaderBodyProps & {
  // Off: the Classic reader, untouched.
  enabled: boolean;
};

type BodyModule = typeof import("@/components/quran/engine/EngineReaderBody");

// The engine reaches native code as it loads, so it is required only here.
const EngineBody = (props: EngineReaderBodyProps) => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { default: Body } = require("@/components/quran/engine/EngineReaderBody") as BodyModule;
  return (
    <PressHost page={props.currentPage}>
      <Body {...props} />
    </PressHost>
  );
};

// Engine pages when switched on; the Classic reader otherwise, and in their
// place if they fail to draw.
const EngineReader = ({ enabled, children, ...props }: EngineReaderProps) => {
  if (!enabled) return <>{children}</>;
  return (
    <EngineBoundary fallback={children}>
      <EngineBody {...props}>{children}</EngineBody>
    </EngineBoundary>
  );
};

export default EngineReader;
