import { loadScenarios } from "@/lib/scenarios";

import Checker from "./Checker";

export default function Home() {
  const scenarios = loadScenarios();

  return <Checker scenarios={scenarios} />;
}
