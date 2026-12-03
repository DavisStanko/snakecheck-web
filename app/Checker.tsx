"use client";

import { useMemo, useRef, useState } from "react";
import type { FormEvent } from "react";

import Board from "@/components/Board";
import {
  CLI_URL,
  DEMO_SNAKE_HREF,
  DEMO_SNAKE_NAME,
  DEMO_SNAKE_URL,
} from "@/lib/demo";
import type {
  CheckResult,
  Expectation,
  Scenario,
  SnakeInfo,
  Verdict,
} from "@/lib/types";

const CONCURRENCY = 8;
const RANK: Record<Verdict, number> = {
  fail: 0,
  contract: 0,
  timeout: 1,
  pass: 2,
};

type RunStatus = "idle" | "running" | "done";
type RunMode = "demo" | "full";
type Json = Record<string, unknown>;
type AbortLocal = { abortLocal: true };

async function postJson(path: string, body: unknown) {
  try {
    const response = await fetch(path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = (await response.json().catch(() => null)) as Json | null;
    return { status: response.status, data };
  } catch (error) {
    return {
      status: 0,
      data: {
        ok: false,
        outcome: "network_error",
        message: error instanceof Error ? error.message : "Network error",
      } as Json,
    };
  }
}

function fallbackInfo(snakeUrl: string): SnakeInfo {
  let name = "Your snake";
  try {
    const parsed = new URL(snakeUrl);
    const segment = parsed.pathname.split("/").filter(Boolean).pop();
    if (segment) {
      name = decodeURIComponent(segment)
        .split(/[-_]+/)
        .filter(Boolean)
        .map((word) => word[0].toUpperCase() + word.slice(1))
        .join(" ");
    } else {
      name = parsed.hostname;
    }
  } catch {
    name = snakeUrl || "Your snake";
  }
  return {
    name,
    author: "",
    color: "#8b5cf6",
    head: "default",
    tail: "default",
    apiversion: "1",
    warning: "",
  };
}

function shortName(name: string) {
  return name.replace(/^test_/, "").replace(/_/g, " ");
}

function acceptedLabel(expect: Expectation | undefined) {
  if (!expect) return "—";
  if (expect.type === "exact") return expect.move ?? "—";
  if (expect.type === "one_of") return (expect.moves ?? []).join(", ") || "—";
  if (expect.type === "not") return `anything but ${(expect.moves ?? []).join(", ")}`;
  return "—";
}

function verdictLabel(verdict: Verdict) {
  if (verdict === "contract") return "contract failure";
  return verdict;
}

export default function Checker({
  scenarios,
  demoIds,
}: {
  scenarios: Scenario[];
  demoIds: string[];
}) {
  const [snakeUrl, setSnakeUrl] = useState("");
  const [mode, setMode] = useState<RunMode>("demo");
  const [runStatus, setRunStatus] = useState<RunStatus>("idle");
  const [snakeInfo, setSnakeInfo] = useState<SnakeInfo | null>(null);
  const [infoWarning, setInfoWarning] = useState("");
  const [localPanel, setLocalPanel] = useState(false);
  const [runError, setRunError] = useState("");
  const [results, setResults] = useState<Record<string, CheckResult>>({});
  const [order, setOrder] = useState<string[]>([]);
  const [focusId, setFocusId] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const resultsRef = useRef<Record<string, CheckResult>>({});
  const startedRef = useRef<Set<string>>(new Set());
  const focusRef = useRef<string | null>(null);
  const selectedRef = useRef<string | null>(null);
  const runTokenRef = useRef(0);

  const scenarioById = useMemo(
    () => new Map(scenarios.map((scenario) => [scenario.id, scenario])),
    [scenarios],
  );

  const activeIds = useMemo(
    () => (mode === "demo" ? demoIds : scenarios.map((scenario) => scenario.id)),
    [demoIds, mode, scenarios],
  );

  const displayOrder = order.length ? order : activeIds;
  const total = order.length || activeIds.length;
  const checked = Object.keys(results).length;
  const passed = Object.values(results).filter((result) => result.verdict === "pass").length;
  const timedOut = Object.values(results).filter(
    (result) => result.verdict === "timeout",
  ).length;
  const failed = Object.values(results).filter(
    (result) =>
      result.verdict === "fail" || result.verdict === "contract",
  ).length;

  const featuredId = selectedId ?? focusId ?? displayOrder[0] ?? null;
  const featuredScenario = featuredId ? scenarioById.get(featuredId) : undefined;
  const featuredResult = featuredId ? results[featuredId] : undefined;

  const running = runStatus === "running";

  const resetRun = () => {
    resultsRef.current = {};
    startedRef.current = new Set();
    focusRef.current = null;
    selectedRef.current = null;
    setResults({});
    setOrder([]);
    setFocusId(null);
    setSelectedId(null);
    setRunStatus("idle");
    setRunError("");
  };

  const changeMode = (next: RunMode) => {
    if (running || next === mode) return;
    setMode(next);
    resetRun();
  };

  const pickNext = (excludeId: string, candidates: string[]) => {
    const startedRunning = candidates.find(
      (id) =>
        id !== excludeId &&
        startedRef.current.has(id) &&
        !resultsRef.current[id],
    );
    if (startedRunning) return startedRunning;
    return candidates.find((id) => !resultsRef.current[id]) ?? null;
  };

  const fetchCheck = async (
    scenarioId: string,
    url: string,
  ): Promise<CheckResult | AbortLocal> => {
    const response = await postJson("/api/check", {
      snakeUrl: url,
      scenarioId,
    });
    const data = response.data;
    if (data?.outcome === "local_private") {
      return { abortLocal: true };
    }
    if (response.status === 200 && data?.ok === true) {
      return data as unknown as CheckResult;
    }
    const message =
      typeof data?.message === "string"
        ? data.message
        : response.status
          ? `HTTP ${response.status}`
          : "Network error";
    return {
      scenarioId,
      played: null,
      latencyMs: 0,
      status: "contract",
      verdict: "contract",
      reason: message,
    };
  };

  const startRun = async (url: string, runMode: RunMode) => {
    const trimmed = url.trim();
    if (!trimmed || running) return;
    const ids = runMode === "demo" ? demoIds : scenarios.map((scenario) => scenario.id);
    if (!ids.length) return;

    const token = runTokenRef.current + 1;
    runTokenRef.current = token;
    setMode(runMode);
    setRunStatus("running");
    setRunError("");
    setLocalPanel(false);
    setInfoWarning("");
    setSnakeInfo(null);
    resultsRef.current = {};
    startedRef.current = new Set();
    focusRef.current = ids[0];
    selectedRef.current = null;
    setResults({});
    setOrder(ids);
    setFocusId(ids[0]);
    setSelectedId(null);

    const infoResponse = await postJson("/api/snake-info", { snakeUrl: trimmed });
    if (runTokenRef.current !== token) return;

    const infoData = infoResponse.data;
    if (infoResponse.status === 200 && infoData?.ok === true && infoData.info) {
      const info = infoData.info as SnakeInfo;
      setSnakeInfo(info);
      setInfoWarning(info.warning || "");
    } else if (infoData?.outcome === "local_private") {
      setLocalPanel(true);
      setRunStatus("idle");
      setOrder([]);
      setFocusId(null);
      return;
    } else {
      setSnakeInfo(fallbackInfo(trimmed));
      setInfoWarning(
        typeof infoData?.message === "string"
          ? infoData.message
          : "Could not read the snake info; checks will report contract failures.",
      );
    }

    const queue = ids.slice();
    let cursor = 0;

    const worker = async () => {
      while (runTokenRef.current === token) {
        const index = cursor;
        cursor += 1;
        if (index >= queue.length) return;
        const scenarioId = queue[index];
        startedRef.current.add(scenarioId);
        const result = await fetchCheck(scenarioId, trimmed);
        if (runTokenRef.current !== token) return;
        if ("abortLocal" in result) {
          runTokenRef.current += 1;
          setLocalPanel(true);
          setRunStatus("idle");
          setOrder([]);
          setFocusId(null);
          return;
        }
        resultsRef.current = {
          ...resultsRef.current,
          [scenarioId]: result,
        };
        setResults(resultsRef.current);

        if (focusRef.current === scenarioId && !selectedRef.current) {
          window.setTimeout(() => {
            if (runTokenRef.current !== token) return;
            if (focusRef.current !== scenarioId || selectedRef.current) return;
            const next = pickNext(scenarioId, queue);
            if (next) {
              focusRef.current = next;
              setFocusId(next);
            }
          }, 550);
        }
      }
    };

    await Promise.all(
      Array.from({ length: Math.min(CONCURRENCY, queue.length) }, () => worker()),
    );
    if (runTokenRef.current !== token) return;

    const sorted = [...ids].sort((a, b) => {
      const aRank = RANK[resultsRef.current[a]?.verdict ?? "fail"];
      const bRank = RANK[resultsRef.current[b]?.verdict ?? "fail"];
      return aRank - bRank;
    });
    setOrder(sorted);
    setFocusId(sorted[0] ?? null);
    setRunStatus("done");
  };

  const submitRun = (event: FormEvent) => {
    event.preventDefault();
    void startRun(snakeUrl, mode);
  };

  const startDemo = () => {
    setSnakeUrl(DEMO_SNAKE_URL);
    void startRun(DEMO_SNAKE_URL, "demo");
  };

  const toggleSelected = (id: string) => {
    const next = selectedRef.current === id ? null : id;
    selectedRef.current = next;
    setSelectedId(next);
  };

  return (
    <div className="page-shell">
      <header className="hero">
        <div className="eyebrow">snakecheck web demo</div>
        <h1>Find the bugs before the arena does.</h1>
        <p className="lede">
          Point snakecheck at any Battlesnake. It sends a set of tactical
          positions to <code>/move</code> and shows the boards, replies, and
          verdicts live. The full command-line tool runs the entire suite
          locally; this page defaults to a fast curated set.
        </p>
      </header>

      <section className="controls" aria-label="Run controls">
        <form className="url-row" onSubmit={submitRun}>
          <input
            className="url-input"
            type="url"
            value={snakeUrl}
            onChange={(event) => setSnakeUrl(event.target.value)}
            placeholder="https://your-snake.example.com"
            aria-label="Snake URL"
            spellCheck={false}
          />
          <button
            className="run-button"
            type="submit"
            disabled={running || !snakeUrl.trim()}
          >
            {running ? "Running..." : "Run checks"}
          </button>
        </form>

        <div className="demo-row">
          <button className="demo-button" type="button" onClick={startDemo} disabled={running}>
            One-click demo run
          </button>
          <span className="demo-link">
            demo snake:{" "}
            <a href={DEMO_SNAKE_HREF} target="_blank" rel="noreferrer">
              {DEMO_SNAKE_NAME}
            </a>
          </span>
        </div>

        <div className="run-options">
          <div className="segmented" role="group" aria-label="Run size">
            <button
              type="button"
              className={mode === "demo" ? "selected" : ""}
              onClick={() => changeMode("demo")}
              disabled={running}
            >
              Demo set ({demoIds.length})
            </button>
            <button
              type="button"
              className={mode === "full" ? "selected" : ""}
              onClick={() => changeMode("full")}
              disabled={running}
            >
              Full suite ({scenarios.length})
            </button>
          </div>
          <div className="counter" aria-live="polite">
            <span>
              checked <strong>{checked}</strong> of <strong>{total}</strong>
            </span>
            <span className="stat pass">passed {passed}</span>
            <span className="stat fail">failed {failed}</span>
            <span className="stat timeout">timed out {timedOut}</span>
          </div>
        </div>

        {snakeInfo ? (
          <div className="snake-strip">
            <span
              className="swatch"
              style={{ background: snakeInfo.color }}
              aria-hidden="true"
            />
            <span className="snake-name">{snakeInfo.name}</span>
            {snakeInfo.author ? (
              <span className="snake-author">by {snakeInfo.author}</span>
            ) : null}
            <span className="snake-customization">
              head {snakeInfo.head} · tail {snakeInfo.tail}
            </span>
          </div>
        ) : null}
        {infoWarning ? <p className="warning">{infoWarning}</p> : null}
        {runError ? <p className="error">{runError}</p> : null}
      </section>

      {localPanel ? (
        <section className="local-panel" aria-label="Local snake help">
          <div>
            <h2>That snake is on a local or private network.</h2>
            <p>
              A public web page cannot reach <code>localhost</code>, a LAN
              address, or a cloud metadata endpoint. That is also why the demo
              refuses those URLs before making any request.
            </p>
            <p>
              The CLI runs the same checks from your machine, against your local
              snake, in under a minute.
            </p>
          </div>
          <a className="cli-button" href={CLI_URL} target="_blank" rel="noreferrer">
            Get the CLI tool
          </a>
        </section>
      ) : null}

      {featuredScenario ? (
        <section className="featured" aria-label="Featured scenario">
          <div className="board-column">
            <Board
              board={featuredScenario.board}
              youId={featuredScenario.you?.id}
              snakeInfo={snakeInfo}
              played={featuredResult?.played}
              verdict={featuredResult?.verdict}
            />
          </div>
          <div className="detail-column">
            <div className="detail-top">
              <span
                className={`pill ${
                  featuredResult ? featuredResult.verdict : "pending"
                }`}
              >
                {featuredResult ? verdictLabel(featuredResult.verdict) : "in focus"}
              </span>
              {selectedId ? (
                <button
                  type="button"
                  className="close-button"
                  onClick={() => toggleSelected(selectedId)}
                >
                  close
                </button>
              ) : null}
            </div>
            <h2>{shortName(featuredScenario.name)}</h2>
            <div className="detail-meta">
              {featuredScenario.mode} · turn {featuredScenario.turn}
            </div>
            <p className="note">
              {featuredScenario.note || "No note for this scenario."}
            </p>
            <dl className="facts">
              <div>
                <dt>accepted</dt>
                <dd>{acceptedLabel(featuredScenario.expect)}</dd>
              </div>
              <div>
                <dt>played</dt>
                <dd>{featuredResult?.played ?? "—"}</dd>
              </div>
              <div>
                <dt>latency</dt>
                <dd>
                  {featuredResult ? `${Math.round(featuredResult.latencyMs)} ms` : "—"}
                </dd>
              </div>
            </dl>
            {featuredResult?.reason ? (
              <p className="reason">{featuredResult.reason}</p>
            ) : null}
            {!featuredResult && running ? (
              <p className="waiting">Waiting for this scenario to finish...</p>
            ) : null}
          </div>
        </section>
      ) : null}

      <section className="tiles-section" aria-label="Scenario results">
        <div className="tiles-head">
          <h2>{runStatus === "done" ? "Results" : "Scenarios"}</h2>
          {runStatus === "done" ? (
            <span className="tiles-note">failures first, then timeouts, then passes</span>
          ) : null}
        </div>
        <div className="tiles">
          {displayOrder.map((id) => {
            const scenario = scenarioById.get(id);
            const result = results[id];
            const verdict = result?.verdict;
            return (
              <button
                key={id}
                type="button"
                className={`tile ${verdict ?? "pending"} ${
                  selectedId === id ? "selected" : ""
                }`}
                onClick={() => toggleSelected(id)}
                title={scenario?.name ?? id}
              >
                <span className="tile-name">{shortName(scenario?.name ?? id)}</span>
                <span className="tile-meta">
                  {result
                    ? `${result.played ?? "—"} · ${Math.round(result.latencyMs)} ms`
                    : "queued"}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      <a
        className="gh-note"
        href={CLI_URL}
        target="_blank"
        rel="noreferrer"
        aria-label="Get the snakecheck CLI tool"
      >
        <span className="gh-note-text">power user? get the CLI tool</span>
        <svg className="gh-arrow" viewBox="0 0 120 70" aria-hidden="true">
          <path
            d="M6 62c9-26 34-44 60-40 14 2 24 11 29 25 2 6 2 12 1 18"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.4"
            strokeLinecap="round"
          />
          <path
            d="M87 54c3 5 6 9 9 13 4-3 8-6 13-8"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
        <span className="gh-logo" aria-hidden="true">
          <svg viewBox="0 0 16 16" width="22" height="22" fill="currentColor">
            <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.47 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8Z" />
          </svg>
        </span>
      </a>
    </div>
  );
}
