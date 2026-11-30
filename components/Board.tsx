"use client";

import { useEffect, useId, useState } from "react";

import type {
  Board as BoardState,
  Point,
  Snake,
  SnakeInfo,
  Verdict,
} from "@/lib/types";

const CELL = 40;
const GAP = 4;
const PAD = 10;
const OPPONENT_COLORS = ["#ef4444", "#f59e0b", "#06b6d4", "#8b5cf6", "#ec4899", "#64748b"];

type SvgAsset = { inner: string };
type AssetKind = "head" | "tail";
type LoadedAsset = { key: string; asset: SvgAsset | null };

const assetCache = new Map<string, Promise<SvgAsset | null>>();

async function fetchAsset(kind: AssetKind, name: string): Promise<SvgAsset | null> {
  const response = await fetch(
    `/customizations/${kind}s/${encodeURIComponent(name)}.svg`,
  );
  if (!response.ok) return null;
  const text = await response.text();
  const document = new DOMParser().parseFromString(text, "image/svg+xml");
  const root = document.documentElement;
  if (!root || root.nodeName.toLowerCase() === "parsererror") return null;
  return { inner: root.innerHTML };
}

function loadAsset(kind: AssetKind, name: string): Promise<SvgAsset | null> {
  const key = `${kind}:${name}`;
  const cached = assetCache.get(key);
  if (cached) return cached;

  const promise = (async () => {
    const requested = await fetchAsset(kind, name).catch(() => null);
    if (requested) return requested;
    if (name !== "default") {
      return fetchAsset(kind, "default").catch(() => null);
    }
    return null;
  })();

  assetCache.set(key, promise);
  return promise;
}

function useSvgAsset(kind: AssetKind, name: string) {
  const key = `${kind}:${name}`;
  const [loaded, setLoaded] = useState<LoadedAsset | null>(null);

  useEffect(() => {
    let alive = true;
    loadAsset(kind, name).then((asset) => {
      if (alive) setLoaded({ key, asset });
    });
    return () => {
      alive = false;
    };
  }, [key, kind, name]);

  return loaded?.key === key ? loaded.asset : null;
}

function pointKey(point: Point) {
  return `${point.x},${point.y}`;
}

function validColor(color: string | undefined): color is string {
  return Boolean(color && /^#[0-9a-fA-F]{6}$/.test(color));
}

function headTransform(body: Point[]) {
  const head = body[0];
  const neck = body[1] ?? head;
  if (!head) return "";
  if (head.x < neck.x) return "scale(-1,1) translate(-100, 0)";
  if (head.y > neck.y) return "rotate(-90, 50, 50)";
  if (head.y < neck.y) return "rotate(90, 50, 50)";
  return "";
}

function tailTransform(body: Point[]) {
  const tail = body[body.length - 1];
  if (!tail) return "";
  let index = body.length - 2;
  let preTail = body[index];
  while (preTail && preTail.x === tail.x && preTail.y === tail.y) {
    index -= 1;
    preTail = body[index];
  }
  if (!preTail) return "";
  if (preTail.x > tail.x) return "scale(-1,1) translate(-100,0)";
  if (preTail.y > tail.y) return "scale(-1,1) translate(-100,0) rotate(90, 50, 50)";
  if (preTail.y < tail.y) return "scale(-1,1) translate(-100,0) rotate(-90, 50, 50)";
  return "";
}

function SnakeSprite({
  snake,
  fallbackColor,
  isYou,
  snakeInfo,
  cellX,
  cellY,
}: {
  snake: Snake;
  fallbackColor: string;
  isYou: boolean;
  snakeInfo: SnakeInfo | null;
  cellX: (x: number) => number;
  cellY: (y: number) => number;
}) {
  const custom = snake.customizations ?? {};
  const color = validColor(custom.color)
    ? custom.color
    : isYou && validColor(snakeInfo?.color)
      ? snakeInfo.color
      : fallbackColor;
  const headName = custom.head || (isYou ? snakeInfo?.head : undefined) || "default";
  const tailName = custom.tail || (isYou ? snakeInfo?.tail : undefined) || "default";
  const headAsset = useSvgAsset("head", headName);
  const tailAsset = useSvgAsset("tail", tailName);

  const body = snake.body ?? [];
  const head = body[0];
  const tail = body[body.length - 1];
  const points = body
    .map((point) => `${cellX(point.x) + CELL / 2},${cellY(point.y) + CELL / 2}`)
    .join(" ");
  const tailVisible = tail && head && !(tail.x === head.x && tail.y === head.y);

  return (
    <g>
      {tailVisible && tailAsset ? (
        <svg
          x={cellX(tail.x)}
          y={cellY(tail.y)}
          width={CELL}
          height={CELL}
          viewBox="0 0 100 100"
          fill={color}
          overflow="visible"
          aria-hidden="true"
        >
          <g
            transform={tailTransform(body)}
            dangerouslySetInnerHTML={{ __html: tailAsset.inner }}
          />
        </svg>
      ) : null}
      {body.length > 1 ? (
        <polyline
          points={points}
          fill="none"
          stroke={color}
          strokeWidth={CELL}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      ) : null}
      {head && headAsset ? (
        <svg
          x={cellX(head.x)}
          y={cellY(head.y)}
          width={CELL}
          height={CELL}
          viewBox="0 0 100 100"
          fill={color}
          overflow="visible"
          aria-hidden="true"
        >
          <g
            transform={headTransform(body)}
            dangerouslySetInnerHTML={{ __html: headAsset.inner }}
          />
        </svg>
      ) : null}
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

  let opponentIndex = 0;
  const fallbackColors = new Map<string, string>();
  for (const snake of snakes) {
    if (snake.id === youId) {
      fallbackColors.set(snake.id, snakeInfo?.color ?? "#22c55e");
    } else {
      fallbackColors.set(
        snake.id,
        OPPONENT_COLORS[opponentIndex % OPPONENT_COLORS.length],
      );
      opponentIndex += 1;
    }
  }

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

      {snakes.map((snake) => (
        <SnakeSprite
          key={`snake-${snake.id}`}
          snake={snake}
          fallbackColor={fallbackColors.get(snake.id) ?? "#64748b"}
          isYou={snake.id === youId}
          snakeInfo={snakeInfo}
          cellX={cellX}
          cellY={cellY}
        />
      ))}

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
