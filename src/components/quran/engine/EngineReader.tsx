import { type ComponentProps, useSyncExternalStore } from "react";

import EngineBoundary from "@/components/quran/engine/EngineBoundary";
import { PressHost } from "@/components/quran/engine/sheet/pressHost";
import type { EngineReaderBodyProps } from "@/components/quran/engine/EngineReaderBody";
import { EngineData } from "@/services/quran-engine/engineData";

type EngineReaderProps = EngineReaderBodyProps & {
  // Off: the Classic reader, untouched.
  enabled: boolean;
};

type BodyModule = typeof import("@/components/quran/engine/EngineReaderBody");

const shownMushaf = () => EngineData.snapshot().mushaf;

// A page number names other ayahs in another mushaf, so its reader opens afresh.
const MushafHost = (props: ComponentProps<typeof PressHost>) => {
  const mushaf = useSyncExternalStore(EngineData.subscribe, shownMushaf);
  return <PressHost key={mushaf} {...props} />;
};

// The engine reaches native code as it loads, so it is required only here.
const EngineBody = (props: EngineReaderBodyProps) => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { default: Body } = require("@/components/quran/engine/EngineReaderBody") as BodyModule;
  return (
    <MushafHost page={props.currentPage}>
      <Body {...props} />
    </MushafHost>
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
