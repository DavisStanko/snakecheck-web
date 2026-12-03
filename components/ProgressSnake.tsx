// snakecheck-web: run snakecheck against any Battlesnake in the browser, live on a real board.
// Copyright (C) 2026 Davis Stanko (https://davisstanko.com)
// License: GPL-3.0-only (see LICENSE.md).
"use client";

import { useEffect, useRef, useState } from "react";

import { useSvgAsset } from "@/lib/customizationAssets";
import type { CheckResult, SnakeInfo } from "@/lib/types";

const NEUTRAL_COLOR = "#8b5cf6";
const MAX_COLUMNS = 30;
const MIN_COLUMNS = 6;
const CELL_HEIGHT = 24;
const GAP = 4;
const PADDING_TOP = 6;

type Segment = { id: string; index: number };
type MarkerCell = Segment & {
  row: number;
  col: number;
  x: number;
  y: number;
};

function validColor(color: string | undefined): color is string {
  return Boolean(color && /^#[0-9a-fA-F]{6}$/.test(color));
}

function segmentClass(result: CheckResult | undefined) {
  if (!result) return "pending";
  if (result.verdict === "pass") return "pass";
  if (result.verdict === "fail") return "fail";
  if (result.verdict === "timeout") return "timeout";
  if (result.verdict === "contract") return "contract";
  return "pending";
}

export default function ProgressSnake({
  ids,
  results,
  checked,
  snakeInfo,
}: {
  ids: string[];
  results: Record<string, CheckResult>;
  checked: number;
  snakeInfo: SnakeInfo | null;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [columns, setColumns] = useState(MAX_COLUMNS);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const headAsset = useSvgAsset("head", snakeInfo?.head || "default");
  const tailAsset = useSvgAsset("tail", snakeInfo?.tail || "default");
  const snakeColor = validColor(snakeInfo?.color) ? snakeInfo.color : NEUTRAL_COLOR;

  useEffect(() => {
    const element = containerRef.current;
    if (!element) return;
    const update = () => {
      const width = element.clientWidth;
      const target = Math.floor((width + GAP) / 18);
      setColumns(Math.max(MIN_COLUMNS, Math.min(MAX_COLUMNS, ids.length || 1, target)));
      setSize({ width, height: element.clientHeight });
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(element);
    return () => observer.disconnect();
  }, [ids.length]);

  const rows: Segment[][] = [];
  for (let start = 0; start < ids.length; start += columns) {
    const row = ids.slice(start, start + columns).map((id, offset) => ({
      id,
      index: start + offset,
    }));
    rows.push(row);
  }

  const snakeActive = checked < ids.length;
  const markerIndices = snakeActive
    ? [checked - 2, checked - 1, checked].filter(
        (index) => index >= 0 && index < ids.length,
      )
    : [];
  const cellWidth =
    size.width > 0 ? (size.width - (columns - 1) * GAP) / columns : 0;
  const markerCells: MarkerCell[] =
    cellWidth > 0
      ? markerIndices.map((index) => {
          const row = Math.floor(index / columns);
          const col = index % columns;
          return {
            id: ids[index],
            index,
            row,
            col,
            x: col * (cellWidth + GAP) + cellWidth / 2,
            y: PADDING_TOP + row * (CELL_HEIGHT + GAP) + CELL_HEIGHT / 2,
          };
        })
      : [];

  const headCell = markerCells.find((cell) => cell.index === checked);
  const tailCell = markerCells.find((cell) => cell.index === checked - 2);
  const tailNeighbour = markerCells.find(
    (cell) => tailCell && cell.index === tailCell.index + 1,
  );

  const runs: MarkerCell[][] = [];
  for (const cell of markerCells) {
    const last = runs[runs.length - 1];
    if (last && last[0].row === cell.row) last.push(cell);
    else runs.push([cell]);
  }

  const headTransform = "";

  const tailTransform =
    tailCell &&
    tailNeighbour &&
    tailNeighbour.row === tailCell.row &&
    tailNeighbour.col > tailCell.col
      ? "scale(-1,1) translate(-100,0)"
      : "";

  return (
    <div className="progress-snake" ref={containerRef} aria-hidden="true">
      {rows.map((row, rowIndex) => (
        <div
          className="progress-row"
          key={`row-${rowIndex}`}
          style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}
        >
          {row.map((segment) => (
            <span
              key={segment.id}
              className={`progress-segment ${segmentClass(results[segment.id])}`}
            />
          ))}
        </div>
      ))}

      {markerCells.length > 0 ? (
        <svg className="progress-marker">
          {runs.map((run, runIndex) => {
            if (run.length < 2) return null;
            const direction =
              Math.sign(run[1].col - run[0].col) ||
              (run[0].row % 2 === 0 ? 1 : -1);
            const halfCell = cellWidth / 2;
            const points = run.map((cell) => ({ x: cell.x, y: cell.y }));
            if (run[0].index !== checked - 2) {
              points[0] = { x: points[0].x - direction * halfCell, y: points[0].y };
            }
            if (run[run.length - 1].index !== checked) {
              points[points.length - 1] = {
                x: points[points.length - 1].x + direction * halfCell,
                y: points[points.length - 1].y,
              };
            }
            return (
              <polyline
                key={`run-${runIndex}`}
                points={points.map((point) => `${point.x},${point.y}`).join(" ")}
                fill="none"
                stroke={snakeColor}
                strokeWidth={CELL_HEIGHT}
                strokeLinecap="butt"
                strokeLinejoin="round"
              />
            );
          })}

          {tailCell ? (
            tailAsset ? (
              <svg
                x={tailCell.x - CELL_HEIGHT / 2}
                y={tailCell.y - CELL_HEIGHT / 2}
                width={CELL_HEIGHT}
                height={CELL_HEIGHT}
                viewBox="0 0 100 100"
                fill={snakeColor}
                overflow="visible"
              >
                <g
                  transform={tailTransform}
                  dangerouslySetInnerHTML={{ __html: tailAsset.inner }}
                />
              </svg>
            ) : (
              <circle
                cx={tailCell.x}
                cy={tailCell.y}
                r={CELL_HEIGHT * 0.22}
                fill={snakeColor}
              />
            )
          ) : null}

          {headCell ? (
            headAsset ? (
              <svg
                x={headCell.x - CELL_HEIGHT / 2}
                y={headCell.y - CELL_HEIGHT / 2}
                width={CELL_HEIGHT}
                height={CELL_HEIGHT}
                viewBox="0 0 100 100"
                fill={snakeColor}
                overflow="visible"
              >
                <g
                  transform={headTransform}
                  dangerouslySetInnerHTML={{ __html: headAsset.inner }}
                />
              </svg>
            ) : (
              <circle
                cx={headCell.x}
                cy={headCell.y}
                r={CELL_HEIGHT * 0.38}
                fill={snakeColor}
              />
            )
          ) : null}
        </svg>
      ) : null}
    </div>
  );
}
