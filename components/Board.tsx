"use client";

import { useEffect, useId, useState } from "react";

import type { Board as BoardState, Point, Snake, SnakeInfo, Verdict } from "@/lib/types";

const CELL = 40;
const GAP = 4;
const PAD = 10;
const OPPONENT_COLORS = ["#ef4444", "#f59e0b", "#06b6d4", "#8b5cf6", "#ec4899", "#64748b"];

type SvgAsset = { viewBox: string; inner: string };
type AssetKind = "head" | "tail";

const assetCache = new Map<string, Promise<SvgAsset | null>>();

function loadAsset(kind: AssetKind, name: string): Promise<SvgAsset | null> {
  const key = `${kind}:${name}`;
  const cached = assetCache.get(key);
  if (cached) return cached;

  const promise = fetch(
    `https://media.battlesnake.com/snakes/${kind}s/${encodeURIComponent(name)}.svg`,
  )
    .then(async (response) => {
      if (!response.ok) return null;
      const text = await response.text();
      const document = new DOMParser().parseFromString(text, "image/svg+xml");
      const root = document.documentElement;
      if (!root || root.nodeName.toLowerCase() === "parsererror") return null;
      return {
        viewBox: root.getAttribute("viewBox") || "0 0 100 100",
        inner: root.innerHTML,
      };
    })
    .catch(() => null);

  assetCache.set(key, promise);
  return promise;
}

function useSvgAsset(kind: AssetKind, name: string | undefined) {
  const key = name ? `${kind}:${name}` : null;
  const [loaded, setLoaded] = useState<{ key: string; asset: SvgAsset | null } | null>(
    null,
  );

  useEffect(() => {
    if (!key || !name) return;
    let alive = true;
    loadAsset(kind, name).then((asset) => {
      if (alive) setLoaded({ key, asset });
    });
    return () => {
      alive = false;
    };
  }, [key, kind, name]);

  return key && loaded?.key === key ? loaded.asset : null;
}

function pointKey(point: Point) {
  return `${point.x},${point.y}`;
}

function directionAngle(from: Point | undefined, to: Point | undefined) {
  if (!from || !to) return 0;
  return (Math.atan2(-(to.y - from.y), to.x - from.x) * 180) / Math.PI;
}

function viewBoxCenter(viewBox: string) {
  const values = viewBox
    .trim()
    .split(/[\s,]+/)
    .map(Number);
  if (values.length !== 4 || values.some(Number.isNaN)) return { x: 50, y: 50 };
  return { x: values[0] + values[2] / 2, y: values[1] + values[3] / 2 };
}

function CustomAsset({
  asset,
  x,
  y,
  angle,
  color,
}: {
  asset: SvgAsset;
  x: number;
  y: number;
  angle: number;
  color: string;
}) {
  const center = viewBoxCenter(asset.viewBox);
  return (
    <svg
      x={x - CELL / 2}
      y={y - CELL / 2}
      width={CELL}
      height={CELL}
      viewBox={asset.viewBox}
      overflow="visible"
      aria-hidden="true"
    >
      <g
        fill={color}
        transform={`rotate(${angle} ${center.x} ${center.y})`}
        dangerouslySetInnerHTML={{ __html: asset.inner }}
      />
    </svg>
  );
}

function GenericHead({
  x,
  y,
  color,
  angle,
}: {
  x: number;
  y: number;
  color: string;
  angle: number;
}) {
  return (
    <g transform={`rotate(${angle} ${x} ${y})`}>
      <circle cx={x} cy={y} r={CELL * 0.38} fill={color} stroke="rgba(15,23,42,.18)" />
      <circle cx={x + CELL * 0.12} cy={y - CELL * 0.11} r={CELL * 0.075} fill="#fff" />
      <circle cx={x + CELL * 0.12} cy={y + CELL * 0.11} r={CELL * 0.075} fill="#fff" />
      <circle cx={x + CELL * 0.145} cy={y - CELL * 0.11} r={CELL * 0.032} fill="#0f172a" />
      <circle cx={x + CELL * 0.145} cy={y + CELL * 0.11} r={CELL * 0.032} fill="#0f172a" />
    </g>
  );
}

export default function Board({
  board,
  youId,
  snakeInfo,
  played,
  verdict,
}: {
  board: BoardState;
  youId: string | undefined;
  snakeInfo: SnakeInfo | null;
  played?: string | null;
  verdict?: Verdict;
}) {
  const headAsset = useSvgAsset("head", snakeInfo?.head);
  const tailAsset = useSvgAsset("tail", snakeInfo?.tail);
  const markerId = useId().replace(/:/g, "");

  const width = Math.max(1, board.width || 11);
  const height = Math.max(1, board.height || 11);
  const svgWidth = PAD * 2 + width * CELL + Math.max(width - 1, 0) * GAP;
  const svgHeight = PAD * 2 + height * CELL + Math.max(height - 1, 0) * GAP;

  const cellX = (x: number) => PAD + x * (CELL + GAP);
  const cellY = (y: number) => PAD + (height - 1 - y) * (CELL + GAP);
  const centerX = (x: number) => cellX(x) + CELL / 2;
  const centerY = (y: number) => cellY(y) + CELL / 2;

  const snakes = board.snakes ?? [];
  const food = board.food ?? [];
  const hazards = board.hazards ?? [];

  const colorFor = (snake: Snake, index: number) => {
    if (snake.id === youId) return snakeInfo?.color ?? "#22c55e";
    const opponentIndex = Math.max(0, index - 1);
    return OPPONENT_COLORS[opponentIndex % OPPONENT_COLORS.length];
  };

  const you = snakes.find((snake) => snake.id === youId);
  const youHead = you?.body?.[0];
  const moveDelta: Record<string, Point> = {
    up: { x: 0, y: 1 },
    down: { x: 0, y: -1 },
    left: { x: -1, y: 0 },
    right: { x: 1, y: 0 },
  };
  const delta = played ? moveDelta[played] : undefined;
  const target =
    youHead && delta ? { x: youHead.x + delta.x, y: youHead.y + delta.y } : undefined;
  const targetOnBoard =
    target && target.x >= 0 && target.y >= 0 && target.x < width && target.y < height
      ? target
      : undefined;
  const moveColor =
    verdict === "pass" ? "#16a34a" : verdict === "fail" ? "#dc2626" : "#d97706";

  return (
    <svg
      className="board-svg"
      viewBox={`0 0 ${svgWidth} ${svgHeight}`}
      role="img"
      aria-label={`Battlesnake board, ${width} by ${height}`}
    >
      <defs>
        <filter id={`${markerId}-shadow`} x="-30%" y="-30%" width="160%" height="160%">
          <feDropShadow dx="1" dy="2" stdDeviation="1.2" floodOpacity="0.28" />
        </filter>
      </defs>
      <rect
        x={0}
        y={0}
        width={svgWidth}
        height={svgHeight}
        rx={14}
        fill="#cbd5e1"
        stroke="rgba(71, 85, 105, 0.34)"
        strokeWidth={1.5}
      />
      {Array.from({ length: width * height }, (_, index) => {
        const x = index % width;
        const y = Math.floor(index / width);
        return (
          <rect
            key={`cell-${x}-${y}`}
            x={cellX(x)}
            y={cellY(y)}
            width={CELL}
            height={CELL}
            rx={3}
            fill="#fafbfd"
            stroke="#e2e8f0"
            strokeWidth={0.75}
          />
        );
      })}

      {snakes.map((snake, index) => {
        const color = colorFor(snake, index);
        const body = snake.body ?? [];
        const points = body.map((point) => `${centerX(point.x)},${centerY(point.y)}`).join(" ");
        if (!points) return null;
        return (
          <g key={`body-${snake.id}`} filter={`url(#${markerId}-shadow)`}>
            <polyline
              points={points}
              fill="none"
              stroke={color}
              strokeWidth={CELL * 0.62}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </g>
        );
      })}

      {snakes.map((snake, index) => {
        const body = snake.body ?? [];
        const head = body[0];
        const neck = body[1] ?? head;
        const tail = body[body.length - 1];
        const beforeTail = body[body.length - 2] ?? tail;
        const color = colorFor(snake, index);
        if (!head) return null;
        const isYou = snake.id === youId;
        const headAngle = directionAngle(neck, head);
        const tailAngle = directionAngle(beforeTail, tail);

        return (
          <g key={`ends-${snake.id}`}>
            {tail && isYou && tailAsset ? (
              <CustomAsset
                asset={tailAsset}
                x={centerX(tail.x)}
                y={centerY(tail.y)}
                angle={tailAngle}
                color={color}
              />
            ) : tail ? (
              <circle
                cx={centerX(tail.x)}
                cy={centerY(tail.y)}
                r={CELL * 0.22}
                fill={color}
                opacity={0.95}
              />
            ) : null}
            {isYou && headAsset ? (
              <CustomAsset
                asset={headAsset}
                x={centerX(head.x)}
                y={centerY(head.y)}
                angle={headAngle}
                color={color}
              />
            ) : (
              <GenericHead
                x={centerX(head.x)}
                y={centerY(head.y)}
                color={color}
                angle={headAngle}
              />
            )}
          </g>
        );
      })}

      {hazards.map((hazard) => (
        <rect
          key={`hazard-${pointKey(hazard)}`}
          x={cellX(hazard.x)}
          y={cellY(hazard.y)}
          width={CELL}
          height={CELL}
          rx={3}
          fill="#000"
          opacity={0.3}
        />
      ))}

      {food.map((apple) => (
        <circle
          key={`food-${pointKey(apple)}`}
          cx={centerX(apple.x)}
          cy={centerY(apple.y)}
          r={CELL / 3.25}
          fill="#f43f5e"
          filter={`url(#${markerId}-shadow)`}
        />
      ))}

      {targetOnBoard && youHead ? (
        <g>
          <line
            x1={centerX(youHead.x)}
            y1={centerY(youHead.y)}
            x2={centerX(targetOnBoard.x)}
            y2={centerY(targetOnBoard.y)}
            stroke={moveColor}
            strokeWidth={4}
            strokeLinecap="round"
            strokeDasharray="5 5"
            opacity={0.85}
          />
          <rect
            x={cellX(targetOnBoard.x) - 2}
            y={cellY(targetOnBoard.y) - 2}
            width={CELL + 4}
            height={CELL + 4}
            rx={5}
            fill="none"
            stroke={moveColor}
            strokeWidth={3}
            opacity={0.9}
          />
        </g>
      ) : null}
    </svg>
  );
}
