// snakecheck-web: run snakecheck against any Battlesnake in the browser, live on a real board.
// Copyright (C) 2026 Davis Stanko (https://davisstanko.com)
// License: GPL-3.0-only (see LICENSE.md).
import fs from "node:fs";
import path from "node:path";

import { scenarioTitle } from "./scenarioTitle";
import type { Scenario } from "./types";

const scenarioDir = path.join(process.cwd(), "snakecheck", "scenarios");
const scenarioTitleCollator = new Intl.Collator("en", {
  numeric: true,
  sensitivity: "base",
});

export function loadScenarios(): Scenario[] {
  const files = fs
    .readdirSync(scenarioDir)
    .filter((file) => file.endsWith(".json"));

  const scenarios = files.map((file) => {
    const raw = JSON.parse(
      fs.readFileSync(path.join(scenarioDir, file), "utf8"),
    ) as {
      name: string;
      mode?: string;
      note?: string;
      expect: Scenario["expect"];
      payload: {
        board: Scenario["board"];
        you: { id: string };
        turn?: number;
      };
    };

    return {
      id: raw.name,
      name: raw.name,
      mode: raw.mode ?? "standard",
      note: raw.note ?? "",
      expect: raw.expect,
      board: {
        ...raw.payload.board,
        food: raw.payload.board.food ?? [],
        hazards: raw.payload.board.hazards ?? [],
        snakes: raw.payload.board.snakes ?? [],
      },
      you: raw.payload.you,
      turn: raw.payload.turn ?? 0,
    };
  });

  return scenarios.sort((a, b) =>
    scenarioTitleCollator.compare(scenarioTitle(a.name), scenarioTitle(b.name)),
  );
}
