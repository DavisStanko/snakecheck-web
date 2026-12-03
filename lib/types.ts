// snakecheck-web: run snakecheck against any Battlesnake in the browser, live on a real board.
// Copyright (C) 2026 Davis Stanko (https://davisstanko.com)
// License: GPL-3.0-only (see LICENSE.md).
export type Point = { x: number; y: number };

export type SnakeCustomizations = {
  color?: string;
  head?: string;
  tail?: string;
};

export type Snake = {
  id: string;
  name?: string;
  health: number;
  body: Point[];
  head?: Point;
  length?: number;
  customizations?: SnakeCustomizations;
};

export type Board = {
  width: number;
  height: number;
  food: Point[];
  hazards: Point[];
  snakes: Snake[];
};

export type Expectation = {
  type: "exact" | "one_of" | "not";
  move?: string;
  moves?: string[];
};

export type Scenario = {
  id: string;
  name: string;
  mode: string;
  note: string;
  expect: Expectation;
  board: Board;
  you: { id: string };
  turn: number;
};

export type Verdict = "pass" | "fail" | "timeout" | "contract";

export type CheckResult = {
  scenarioId: string;
  name?: string;
  mode?: string;
  note?: string;
  expect?: Expectation;
  board?: Board;
  you?: { id: string };
  turn?: number;
  played: string | null;
  latencyMs: number;
  status: Verdict;
  verdict: Verdict;
  reason: string;
};

export type SnakeInfo = {
  name: string;
  author: string;
  color: string;
  head: string;
  tail: string;
  apiversion: string;
  version?: string | null;
  warning?: string;
};
