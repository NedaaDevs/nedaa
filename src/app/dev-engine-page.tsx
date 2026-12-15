import { Redirect } from "expo-router";

import { canRunEngine } from "@/services/quran-engine/engineSupport";

type BodyModule = typeof import("@/components/quran/engine/DevEnginePageBody");

// Developer builds: one engine page (?page=604&night=1); &bench=1&turns=80
// times the turns. Release, and a phone the engine cannot run on, go home.
const DevEnginePage = () => {
  if (!__DEV__ || !canRunEngine()) return <Redirect href="/" />;
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { default: Body } = require("@/components/quran/engine/DevEnginePageBody") as BodyModule;
  return <Body />;
};

export default DevEnginePage;
