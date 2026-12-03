// snakecheck-web: run snakecheck against any Battlesnake in the browser, live on a real board.
// Copyright (C) 2026 Davis Stanko (https://davisstanko.com)
// License: GPL-3.0-only (see LICENSE.md).
"use client";

import { useEffect, useState } from "react";

export type SvgAsset = { inner: string };
export type AssetKind = "head" | "tail";
export type LoadedAsset = { key: string; asset: SvgAsset | null };

const assetCache = new Map<string, Promise<SvgAsset | null>>();

async function fetchAsset(url: string): Promise<SvgAsset | null> {
  const response = await fetch(url);
  if (!response.ok) return null;
  const text = await response.text();
  const document = new DOMParser().parseFromString(text, "image/svg+xml");
  const root = document.documentElement;
  if (!root || root.nodeName.toLowerCase() === "parsererror") return null;
  return { inner: root.innerHTML };
}

async function loadNamedAsset(
  kind: AssetKind,
  name: string,
): Promise<SvgAsset | null> {
  const encoded = encodeURIComponent(name);
  const local = await fetchAsset(`/customizations/${kind}s/${encoded}.svg`).catch(
    () => null,
  );
  if (local) return local;

  if (name !== "default") {
    return loadNamedAsset(kind, "default");
  }
  return null;
}

export function loadAsset(kind: AssetKind, name: string): Promise<SvgAsset | null> {
  const key = `${kind}:${name}`;
  const cached = assetCache.get(key);
  if (cached) return cached;

  const promise = loadNamedAsset(kind, name);

  assetCache.set(key, promise);
  return promise;
}

export function useSvgAsset(kind: AssetKind, name: string) {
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
