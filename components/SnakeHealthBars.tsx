// snakecheck-web: run snakecheck against any Battlesnake in the browser, live on a real board.
// Copyright (C) 2026 Davis Stanko (https://davisstanko.com)
// License: GPL-3.0-only (see LICENSE.md).
import { OPPONENT_COLORS, YOU_FALLBACK_COLOR, validColor } from "@/lib/colors";
import type { Board, SnakeInfo } from "@/lib/types";

export default function SnakeHealthBars({
  board,
  youId,
  snakeInfo,
}: {
  board: Board;
  youId: string | undefined;
  snakeInfo: SnakeInfo | null;
}) {
  const rows = (board.snakes ?? []).map((snake, snakeIndex) => {
    const isYou = snake.id === youId;
    const custom = snake.customizations ?? {};
    const opponentIndex = (board.snakes ?? [])
      .slice(0, snakeIndex)
      .filter((candidate) => candidate.id !== youId).length;
    const opponentNumber = opponentIndex + 1;
    let color: string;

    if (isYou) {
      color = validColor(snakeInfo?.color)
        ? snakeInfo.color
        : validColor(custom.color)
          ? custom.color
          : YOU_FALLBACK_COLOR;
    } else {
      color = validColor(custom.color)
        ? custom.color
        : OPPONENT_COLORS[opponentIndex % OPPONENT_COLORS.length];
    }

    const rawName = (snake.name || "").trim();
    const isGenericOpponent = !rawName || /^Opponent \d+$/i.test(rawName);
    const name = isYou
      ? snakeInfo?.name || "You"
      : isGenericOpponent
        ? `Opponent ${opponentNumber}`
        : rawName;
    const author = isYou ? snakeInfo?.author : "";
    const health = Math.max(0, Math.min(100, Number(snake.health) || 0));
    const length = snake.length ?? snake.body?.length ?? 0;

    return { snake, name, author, health, length, color };
  });

  if (!rows.length) return null;

  return (
    <div className="health-bars" aria-label="Snake health">
      {rows.map(({ snake, name, author, health, length, color }) => (
        <div className="health-row" key={snake.id}>
          <div className="health-top">
            <div className="health-identity">
              <span className="health-name">{name}</span>
              {author ? <span className="health-author">by {author}</span> : null}
            </div>
            <span className="health-length" title="Length">
              {length}
            </span>
          </div>
          <div className="health-track">
            <div
              className="health-fill"
              style={{ width: `${health}%`, background: color }}
            />
            <span className={`health-value ${health < 12 ? "low" : ""}`}>
              {health}
            </span>
          </div>
        </div>
      ))}
    </div>
  );
}
