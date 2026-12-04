// snakecheck-web: run snakecheck against any Battlesnake in the browser, live on a real board.
// Copyright (C) 2026 Davis Stanko (https://davisstanko.com)
// License: GPL-3.0-only (see LICENSE.md).
"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { FormEvent } from "react";

import Board from "@/components/Board";
import ProgressSnake from "@/components/ProgressSnake";
import SnakeHealthBars from "@/components/SnakeHealthBars";
import {
  CLI_URL,
  DEMO_SNAKE_AUTHOR,
  DEMO_SNAKE_NAME,
  DEMO_SNAKE_URL,
} from "@/lib/demo";
import { scenarioTitle } from "@/lib/scenarioTitle";
import type {
  CheckResult,
  Expectation,
  Scenario,
  SnakeInfo,
  Verdict,
} from "@/lib/types";

const RANK: Record<Verdict, number> = {
  fail: 0,
  timeout: 1,
  contract: 2,
  pass: 3,
};

type RunStatus = "idle" | "running" | "done";
type Json = Record<string, unknown>;
type AbortLocal = { abortLocal: true };

function nextPaint() {
  return new Promise<void>((resolve) => {
    let settled = false;
    const finish = () => {
      if (!settled) {
        settled = true;
        resolve();
      }
    };
    requestAnimationFrame(() => requestAnimationFrame(finish));
    setTimeout(finish, 60);
  });
}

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

function acceptedLabel(expect: Expectation | undefined) {
  if (!expect) return "—";
  if (expect.type === "exact") return expect.move ?? "—";
  if (expect.type === "one_of") return (expect.moves ?? []).join(", ") || "—";
  if (expect.type === "not") return `anything but ${(expect.moves ?? []).join(", ")}`;
  return "—";
}

function verdictLabel(verdict: Verdict) {
  if (verdict === "contract") return "error";
  return verdict;
}

export default function Checker({ scenarios }: { scenarios: Scenario[] }) {
  const [snakeUrl, setSnakeUrl] = useState("");
  const [runStatus, setRunStatus] = useState<RunStatus>("idle");
  const [snakeInfo, setSnakeInfo] = useState<SnakeInfo | null>(null);
  const [infoWarning, setInfoWarning] = useState("");
  const [runError, setRunError] = useState("");
  const [localPanel, setLocalPanel] = useState(false);
  const [results, setResults] = useState<Record<string, CheckResult>>({});
  const [order, setOrder] = useState<string[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const resultsRef = useRef<Record<string, CheckResult>>({});
  const resultsCardRef = useRef<HTMLElement | null>(null);
  const featuredRef = useRef<HTMLElement | null>(null);
  const selectedRef = useRef<string | null>(null);
  const runTokenRef = useRef(0);
  const [resultsBelow, setResultsBelow] = useState(false);

  const scenarioById = useMemo(
    () => new Map(scenarios.map((scenario) => [scenario.id, scenario])),
    [scenarios],
  );
  const allIds = useMemo(() => scenarios.map((scenario) => scenario.id), [scenarios]);

  useEffect(() => {
    const element = resultsCardRef.current;
    if (!element) return;
    const observer = new IntersectionObserver(([entry]) => {
      setResultsBelow(!entry.isIntersecting && entry.boundingClientRect.top > 0);
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const displayOrder = order.length ? order : allIds;
  const total = order.length || allIds.length;
  const checked = Object.keys(results).length;
  const passed = Object.values(results).filter((result) => result.verdict === "pass").length;
  const timedOut = Object.values(results).filter(
    (result) => result.verdict === "timeout",
  ).length;
  const failed = Object.values(results).filter(
    (result) => result.verdict === "fail",
  ).length;
  const errors = Object.values(results).filter(
    (result) => result.verdict === "contract",
  ).length;

  const featuredId = selectedId ?? allIds[0] ?? null;
  const featuredScenario = featuredId ? scenarioById.get(featuredId) : undefined;
  const featuredResult = selectedId
    ? results[selectedId]
    : runStatus === "done" && featuredId
      ? results[featuredId]
      : undefined;
  const running = runStatus === "running";
  const hasRun = runStatus !== "idle" || checked > 0;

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

  const startRun = async (url: string) => {
    const trimmed = url.trim();
    if (!trimmed || running || !allIds.length) return;

    const token = runTokenRef.current + 1;
    runTokenRef.current = token;
    resultsRef.current = {};
    setRunStatus("running");
    setLocalPanel(false);
    setInfoWarning("");
    setRunError("");
    setSnakeInfo(null);
    setResults({});
    setOrder(allIds);
    selectedRef.current = null;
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
      return;
    } else {
      const message =
        typeof infoData?.message === "string"
          ? infoData.message
          : "The snake did not answer GET /.";
      setRunError(`Could not check the snake: ${message}`);
      setRunStatus("idle");
      setOrder([]);
      setResults({});
      resultsRef.current = {};
      selectedRef.current = null;
      setSelectedId(null);
      return;
    }

    for (const scenarioId of allIds) {
      if (runTokenRef.current !== token) return;
        const result = await fetchCheck(scenarioId, trimmed);
      if (runTokenRef.current !== token) return;
      if ("abortLocal" in result) {
        runTokenRef.current += 1;
        setLocalPanel(true);
        setRunStatus("idle");
        setOrder([]);
          return;
      }
      resultsRef.current = {
        ...resultsRef.current,
        [scenarioId]: result,
      };
      setResults(resultsRef.current);
      await nextPaint();
    }
    if (runTokenRef.current !== token) return;

    const sorted = [...allIds].sort((a, b) => {
      const aRank = RANK[resultsRef.current[a]?.verdict ?? "fail"];
      const bRank = RANK[resultsRef.current[b]?.verdict ?? "fail"];
      return aRank - bRank;
    });
    setOrder(sorted);
    if (!selectedRef.current) {
      const fallback = sorted[0] ?? allIds[0] ?? null;
      selectedRef.current = fallback;
      setSelectedId(fallback);
    }
    setRunStatus("done");
  };

  const submitRun = (event: FormEvent) => {
    event.preventDefault();
    void startRun(snakeUrl);
  };

  const startDemo = () => {
    setSnakeUrl(DEMO_SNAKE_URL);
    void startRun(DEMO_SNAKE_URL);
  };

  const selectScenario = (id: string) => {
    selectedRef.current = id;
    setSelectedId(id);
    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => {
        featuredRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
      });
    });
  };

  return (
    <div className="page-shell">
      <header className="hero">
        <div className="eyebrow">Snakecheck</div>
        <h1>Find the bugs before matchmaking does.</h1>
        <p className="lede">
          Link any Battlesnake to test against {scenarios.length}{" "}
          tactical positions in seconds.
        </p>
      </header>

      <section className="controls" aria-label="Run controls">
        <form className="url-row" onSubmit={submitRun}>
          <input
            className="url-input"
            type="text"
            inputMode="url"
            value={snakeUrl}
            onChange={(event) => setSnakeUrl(event.target.value)}
            placeholder="https://your-snake.example.com"
            aria-label="Snake URL"
            spellCheck={false}
          />
          <div className="run-actions">
            <button
              className="run-button"
              type="submit"
              disabled={running || !snakeUrl.trim()}
            >
              {running ? "Running..." : "Run checks"}
            </button>
            <div className="demo-control">
              <button
                className="demo-button"
                type="button"
                onClick={startDemo}
                disabled={running}
              >
                <span className="demo-title">
                  <svg className="demo-play" viewBox="0 0 12 12" aria-hidden="true">
                    <path d="M2 1.5v9l8-4.5z" fill="currentColor" />
                  </svg>
                  No snake? No problem!
                </span>
                <span className="demo-subtitle">
                  Use {DEMO_SNAKE_NAME} by {DEMO_SNAKE_AUTHOR}
                </span>
              </button>
            </div>
          </div>
        </form>

        {infoWarning ? <p className="warning">{infoWarning}</p> : null}
        {runError ? (
          <p className="error" role="alert">
            {runError}
          </p>
        ) : null}
      </section>

      <section className="progress-card" aria-label="Run progress">
        <ProgressSnake
          ids={allIds}
          results={results}
          checked={checked}
          snakeInfo={snakeInfo}
        />
        <div className="run-status-row">
          <div className="counter" aria-live="polite">
            <span className="stat pass">passed {passed}</span>
            <span className="stat fail">failed {failed}</span>
            <span className="stat timeout">timed out {timedOut}</span>
            <span className="stat errors">errors {errors}</span>
            <span className="stat total">total {total}</span>
          </div>
        </div>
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
        <section className="featured" aria-label="Featured scenario" ref={featuredRef}>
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
            {featuredResult ? (
              <div className="detail-top">
                <span className={`pill ${featuredResult.verdict}`}>
                  {verdictLabel(featuredResult.verdict)}
                </span>
              </div>
            ) : null}
            <h2>{scenarioTitle(featuredScenario.name)}</h2>
            <div className="detail-meta">{featuredScenario.mode}</div>
            <SnakeHealthBars
              board={featuredScenario.board}
              youId={featuredScenario.you?.id}
              snakeInfo={snakeInfo}
            />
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
            {featuredResult?.verdict === "contract" || featuredResult?.reason ? (
              <p className="reason">
                {featuredResult.reason || "no usable reply"}
              </p>
            ) : null}
          </div>
        </section>
      ) : null}

      <section className="tiles-section" aria-label="Scenario results" ref={resultsCardRef}>
        <div className="tiles-head">
          <h2>{runStatus === "done" ? "Results" : "Scenarios"}</h2>
          <div className="tiles-head-side">
            {runStatus === "done" ? (
              <span className="tiles-note">
                failures, then timeouts, then errors, then passes
              </span>
            ) : null}
          </div>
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
                onClick={() => selectScenario(id)}
                title={scenario?.name ?? id}
              >
                <span className="tile-name">{scenarioTitle(scenario?.name ?? id)}</span>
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
        aria-label="Get the Snakecheck CLI tool"
      >
        <span className="gh-note-text">Power user? Get the CLI tool</span>
        <span className="gh-logo" aria-hidden="true">
          <svg viewBox="0 0 16 16" width="22" height="22" fill="currentColor">
            <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.47 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8Z" />
          </svg>
        </span>
      </a>

      {hasRun && resultsBelow ? (
        <button
          type="button"
          className="scroll-results"
          onClick={() =>
            resultsCardRef.current?.scrollIntoView({ behavior: "smooth", block: "start" })
          }
        >
          <span>scroll down for results</span>
          <svg className="scroll-results-arrow" viewBox="0 0 16 16" aria-hidden="true">
            <path
              d="M8 2v11m0 0 4-4m-4 4-4-4"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </button>
      ) : null}

      <footer className="page-footer">
        © {new Date().getFullYear()} Davis Stanko
      </footer>
    </div>
  );
}
