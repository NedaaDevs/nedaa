import { Redirect } from "expo-router";

type BodyModule = typeof import("@/components/quran/engine/DevEnginePageBody");

// Developer builds: one engine page (?page=604&night=1); &bench=1&turns=80
// times the turns. Release goes home and never requires the engine.
const DevEnginePage = () => {
  if (!__DEV__) return <Redirect href="/" />;
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { default: Body } = require("@/components/quran/engine/DevEnginePageBody") as BodyModule;
  return <Body />;
};

export default DevEnginePage;
