// snakecheck-web: run snakecheck against any Battlesnake in the browser, live on a real board.
// Copyright (C) 2026 Davis Stanko (https://davisstanko.com)
// License: GPL-3.0-only (see LICENSE.md).
export function scenarioTitle(name: string) {
  return name.replace(/^test_/, "").replace(/_/g, " ");
}
