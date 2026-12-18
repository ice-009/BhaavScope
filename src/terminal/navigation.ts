"use client";

import { useSyncExternalStore } from "react";
import { updateActiveCell, updateScreener, useTerminal } from "./store";
import { hrefOf, type AppPage, type DockView } from "./shellModel";

// Moving between BhaavScope's pages (#191) from anywhere, React or not: the shell
// registers the router (setNavigator) and helpers such as openDockView call
// goTo. Also the chart's arrival: a stock opened on the Chart page from Trading
// or Portfolio, which is the only time the chart shows that list's trade levels
// and its ‹ › stepping (the Chart page otherwise suggests nothing).

let navigate: ((href: string) => void) | null = null;
let currentPage: AppPage = "chart";

/** The shell's router and current page (AppShell keeps these up to date). */
export function setNavigator(push: ((href: string) => void) | null, page: AppPage) {
  navigate = push;
  currentPage = page;
}

export const getPage = () => currentPage;

export function goTo(href: string) {
  if (navigate) navigate(href);
  else if (typeof window !== "undefined") window.location.assign(href);
}

/** Open a section's page, remembering it as the last one. */
export function openSection(view: DockView) {
  updateScreener({ view });
  goTo(hrefOf(view));
}

// ── Arrival on the chart ────────────────────────────────────────────────────

export interface Arrival {
  from: Exclude<AppPage, "chart">;
  symbol: string;
}

let arrival: Arrival | null = null;
const listeners = new Set<() => void>();
const setArrival = (next: Arrival | null) => {
  arrival = next;
  for (const listener of listeners) listener();
};

/** The list the chart's stock came from, while the chart is still on that stock (null otherwise). */
export function useArrival(): Arrival | null {
  const value = useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    () => arrival,
    () => null,
  );
  const symbol = useTerminal((state) => state.cells[state.activeCell]?.symbol ?? "");
  return value && value.symbol === symbol ? value : null;
}

/**
 * Show a stock on the Chart page, coming from a list (Trading or Portfolio):
 * the chart remembers where it came from, for its levels and the way back.
 */
export function openOnChartPage(symbol: string, patch: Parameters<typeof updateActiveCell>[0] = {}) {
  if (currentPage !== "chart") setArrival({ from: currentPage, symbol });
  chartRequested = currentPage !== "chart";
  updateActiveCell({ ...patch, symbol });
  if (chartRequested) goTo("/");
}

let chartRequested = false;

/** True once after openOnChartPage went to the chart itself (the shell then doesn't navigate again). */
export function takeChartRequest(): boolean {
  const requested = chartRequested;
  chartRequested = false;
  return requested;
}

/** Remember that the chart's stock was picked on another page (the shell, when it has no preview there). */
export function markArrival(from: AppPage, symbol: string) {
  if (from !== "chart") setArrival({ from, symbol });
}

/** The chart stepped to another stock of the same list (‹ ›): it still came from there. */
export function followArrival(symbol: string) {
  if (arrival && arrival.symbol !== symbol) setArrival({ ...arrival, symbol });
}

/** Forget where the chart came from (the user went back, or picked another stock). */
export const clearArrival = () => setArrival(null);
