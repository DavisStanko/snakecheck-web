"use client";

import { useEffect, useRef, useState } from "react";

import { useSvgAsset } from "@/lib/customizationAssets";
import type { CheckResult, SnakeInfo } from "@/lib/types";

const NEUTRAL_COLOR = "#8b5cf6";
const MAX_COLUMNS = 30;
const MIN_COLUMNS = 6;

type Segment = { id: string; index: number };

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
  const headAsset = useSvgAsset("head", snakeInfo?.head || "default");
  const headColor = validColor(snakeInfo?.color) ? snakeInfo.color : NEUTRAL_COLOR;

  useEffect(() => {
    const element = containerRef.current;
    if (!element) return;
    const update = () => {
      const width = element.clientWidth;
      const target = Math.floor((width + 4) / 18);
      setColumns(Math.max(MIN_COLUMNS, Math.min(MAX_COLUMNS, ids.length || 1, target)));
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(element);
    return () => observer.disconnect();
  }, [ids.length]);

  const snakeActive = checked < ids.length;
  const headIndex = snakeActive ? checked : -1;
  const bodyIndices = snakeActive
    ? [checked - 1, checked - 2].filter((index) => index >= 0)
    : [];
  const rows: Segment[][] = [];
  for (let start = 0; start < ids.length; start += columns) {
    const row = ids.slice(start, start + columns).map((id, offset) => ({
      id,
      index: start + offset,
    }));
    if (rows.length % 2 === 1) row.reverse();
    rows.push(row);
  }

  return (
    <div className="progress-snake" ref={containerRef} aria-hidden="true">
      {rows.map((row, rowIndex) => (
        <div
          className="progress-row"
          key={`row-${rowIndex}`}
          style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}
        >
          {row.map((segment) => {
            const isHead = segment.index === headIndex;
            const isBody = bodyIndices.includes(segment.index);
            const flipped = rowIndex % 2 === 1;
            return (
              <span
                key={segment.id}
                className={`progress-segment ${segmentClass(results[segment.id])} ${
                  isHead ? "head" : ""
                } ${isBody ? "body" : ""}`}
              >
                {isBody ? (
                  <span
                    className="progress-body"
                    style={{ background: headColor }}
                  />
                ) : null}
                {isHead ? (
                  <span
                    className={`progress-head ${flipped ? "flipped" : ""}`}
                    style={{ color: headColor }}
                  >
                    {headAsset ? (
                      <svg
                        viewBox="0 0 100 100"
                        fill="currentColor"
                        dangerouslySetInnerHTML={{ __html: headAsset.inner }}
                      />
                    ) : (
                      <span
                        className="progress-head-fallback"
                        style={{ background: headColor }}
                      />
                    )}
                  </span>
                ) : null}
              </span>
            );
          })}
        </div>
      ))}
    </div>
  );
}
