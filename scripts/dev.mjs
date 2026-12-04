// snakecheck-web: run snakecheck against any Battlesnake in the browser, live on a real board.
// Copyright (C) 2026 Davis Stanko (https://davisstanko.com)
// License: GPL-3.0-only (see LICENSE.md).
import { spawn } from "node:child_process";
import path from "node:path";
import process from "node:process";

const root = process.cwd();
const apiUrl = "http://127.0.0.1:3001";
const python = process.env.PYTHON || "python3";
const nextBin = path.join(root, "node_modules", ".bin", "next");

const children = [];
let shuttingDown = false;

function start(command, args, env = process.env) {
  const child = spawn(command, args, {
    cwd: root,
    stdio: "inherit",
    env,
  });
  children.push(child);
  child.on("exit", (code) => {
    if (!shuttingDown) {
      shutdown(code ?? 1);
    }
  });
  return child;
}

function shutdown(code) {
  if (shuttingDown) return;
  shuttingDown = true;
  for (const child of children) {
    if (!child.killed) child.kill("SIGTERM");
  }
  setTimeout(() => process.exit(code), 150);
}

process.on("SIGINT", () => shutdown(0));
process.on("SIGTERM", () => shutdown(0));

start(python, [path.join(root, "scripts", "local_api_server.py")]);
start(nextBin, ["dev"], {
  ...process.env,
  LOCAL_API_URL: apiUrl,
});
