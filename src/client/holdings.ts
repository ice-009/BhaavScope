"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import type { HoldingsResponse } from "@/contracts/api";
import { api } from "./api";

// Portfolio › Holdings in the browser: one fetch of /api/portfolio shared by its
// users, refetched after a change (refreshHoldings).

let version = 0;
const listeners = new Set<() => void>();

/** Ask every useHoldings to load again (after an add, edit or removal). */
export function refreshHoldings() {
  version += 1;
  for (const listener of listeners) listener();
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

/** Your holdings; `loading` until the first answer and after each refresh. */
export function useHoldings(): { data: HoldingsResponse | null; loading: boolean } {
  const current = useSyncExternalStore(subscribe, () => version, () => 0);
  const [result, setResult] = useState<{ version: number; data: HoldingsResponse } | null>(null);
  useEffect(() => {
    let live = true;
    api
      .holdings()
      .then((data) => live && setResult({ version: current, data }))
      .catch((error: unknown) => live && setResult({ version: current, data: { status: "error", error: error instanceof Error ? error.message : "Couldn't load your holdings." } }));
    return () => {
      live = false;
    };
  }, [current]);
  return { data: result?.data ?? null, loading: !result || result.version !== current };
}
