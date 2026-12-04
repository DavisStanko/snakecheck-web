// snakecheck-web: run snakecheck against any Battlesnake in the browser, live on a real board.
// Copyright (C) 2026 Davis Stanko (https://davisstanko.com)
// License: GPL-3.0-only (see LICENSE.md).
import { readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import process from "node:process";

const MEDIA_BASE = "https://media.battlesnake.com/snakes";
const root = process.cwd();
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function fetchAsset(url) {
  let lastStatus = 0;
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    try {
      const response = await fetch(url, {
        headers: {
          "user-agent": "snakecheck-web-customization-sync",
          accept: "image/svg+xml",
        },
        signal: AbortSignal.timeout(10000),
      });
      if (response.ok) return response;
      lastStatus = response.status;
      if (response.status === 404) break;
    } catch {
      lastStatus = 0;
    }
    if (attempt < 3) await wait(attempt * 300);
  }
  return { ok: false, status: lastStatus };
}

async function main() {
  let updated = 0;
  let unchanged = 0;
  const failures = [];

  for (const kind of ["heads", "tails"]) {
    const directory = path.join(root, "public", "customizations", kind);
    let names = [];
    try {
      names = (await readdir(directory))
        .filter((name) => name.endsWith(".svg"))
        .sort();
    } catch {
      continue;
    }

    for (const filename of names) {
      const name = filename.slice(0, -4);
      const url = `${MEDIA_BASE}/${kind}/${encodeURIComponent(name)}.svg`;
      const response = await fetchAsset(url);
      if (!response.ok) {
        failures.push(`${kind}/${name}: HTTP ${response.status || "network error"}`);
        await wait(50);
        continue;
      }

      const data = Buffer.from(await response.arrayBuffer());
      const file = path.join(directory, filename);
      const existing = await readFile(file);
      if (!existing.equals(data)) {
        await writeFile(file, data);
        updated += 1;
      } else {
        unchanged += 1;
      }
      await wait(50);
    }
  }

  console.log(`customizations synced: ${updated} updated, ${unchanged} unchanged`);
  if (failures.length) {
    console.warn(`${failures.length} asset(s) could not be synced this run:`);
    for (const failure of failures) console.warn(`  ${failure}`);
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
