import demoSet from "@/demo-set.json";
import { loadScenarios } from "@/lib/scenarios";

import Checker from "./Checker";

export default function Home() {
  const scenarios = loadScenarios();
  const available = new Set(scenarios.map((scenario) => scenario.id));
  const demoIds = demoSet.filter((id) => available.has(id));

  return <Checker scenarios={scenarios} demoIds={demoIds} />;
}
