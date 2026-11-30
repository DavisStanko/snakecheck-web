"use client";

import { useEffect, useState } from "react";

export type SvgAsset = { inner: string };
export type AssetKind = "head" | "tail";
export type LoadedAsset = { key: string; asset: SvgAsset | null };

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

export function loadAsset(kind: AssetKind, name: string): Promise<SvgAsset | null> {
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
