// snakecheck-web: run snakecheck against any Battlesnake in the browser, live on a real board.
// Copyright (C) 2026 Davis Stanko (https://davisstanko.com)
// License: GPL-3.0-only (see LICENSE.md).
import { loadScenarios } from "@/lib/scenarios";

import Checker from "./Checker";

export default function Home() {
  const scenarios = loadScenarios();

  return <Checker scenarios={scenarios} />;
}
