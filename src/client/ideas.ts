"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import type { IdeasResponse } from "@/contracts/api";
import type { IdeaSide } from "@/core/ideas/score";
import { api } from "./api";

// The idea notebook in the browser: one fetch of /api/ideas shared by its
// users, refetched after a change (refreshIdeas), and the "Save idea" dialog's
// open state (openIdeaDialog), so the chart's trade bar and ⌘K can open it.

let version = 0;
const versionListeners = new Set<() => void>();

/** Ask every useIdeas to load again (after a save, edit or delete). */
export function refreshIdeas() {
  version += 1;
  for (const listener of versionListeners) listener();
}

const subscribeVersion = (listener: () => void) => {
  versionListeners.add(listener);
  return () => void versionListeners.delete(listener);
};

/** Your ideas with scores; `loading` until the first answer. */
export function useIdeas(): { data: IdeasResponse | null; loading: boolean } {
  const current = useSyncExternalStore(subscribeVersion, () => version, () => 0);
  const [result, setResult] = useState<{ version: number; data: IdeasResponse } | null>(null);
  useEffect(() => {
    let live = true;
    api
      .ideas()
      .then((data) => live && setResult({ version: current, data }))
      .catch((error: unknown) => live && setResult({ version: current, data: { status: "error", error: error instanceof Error ? error.message : "Couldn't load your ideas." } }));
    return () => {
      live = false;
    };
  }, [current]);
  return { data: result?.data ?? null, loading: !result || result.version !== current };
}

/** What the dialog starts with. */
export interface IdeaPrefill {
  symbol: string;
  side?: IdeaSide;
  /** The price you are looking at (the server prefers the hub's live price). */
  price: number | null;
  entry?: number | null;
  stop?: number | null;
  target?: number | null;
  source: "chart" | "palette" | "manual";
}

let dialog: IdeaPrefill | null = null;
const dialogListeners = new Set<() => void>();
const setDialog = (next: IdeaPrefill | null) => {
  dialog = next;
  for (const listener of dialogListeners) listener();
};

export const openIdeaDialog = (prefill: IdeaPrefill) => setDialog(prefill);
export const closeIdeaDialog = () => setDialog(null);

export function useIdeaDialog(): IdeaPrefill | null {
  return useSyncExternalStore(
    (listener) => {
      dialogListeners.add(listener);
      return () => void dialogListeners.delete(listener);
    },
    () => dialog,
    () => null,
  );
}
