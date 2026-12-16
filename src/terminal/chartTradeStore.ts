import { useSyncExternalStore } from "react";
import { sameLevels, type TradeLevels } from "@/chart/chartTrade";
import { INTERVAL_META } from "@/core/market/intervals";
import { isPhoneWidth } from "./breakpoints";
import { getState, updateActiveCell, updateScreener } from "./store";
import type { ChartTrade } from "./chartTradeModel";

// Trade on chart (#163): the one trade drawn on the charts, from a TradeCard's
// "Show on chart". An idea to think with: kept in memory only (never with the
// drawings, in localStorage or in the journal), and dragging its levels is a
// what-if. Every chart showing the trade's symbol draws it.

let trade: ChartTrade | null = null;
const listeners = new Set<() => void>();

function set(next: ChartTrade | null) {
  trade = next;
  for (const listener of listeners) listener();
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

/** The trade on the chart, or null. */
export function useChartTrade(): ChartTrade | null {
  return useSyncExternalStore(subscribe, () => trade, () => null);
}

export const getChartTrade = () => trade;

/**
 * Draw a card's trade on the active chart and open its stock there. The chart
 * keeps its timeframe when it already shows the stock (a Flow setup still
 * needs an intraday one); otherwise it opens on the trade's own. Showing the
 * same card again keeps levels dragged since.
 */
export function showTradeOnChart(next: ChartTrade) {
  const keep = trade && trade.key === next.key && sameLevels(trade.original, next.original);
  set(keep && trade ? { ...next, entry: trade.entry, stop: trade.stop, target: trade.target } : next);
  const cell = getState().cells[getState().activeCell];
  const intraday = INTERVAL_META[next.interval].intraday;
  const keepInterval = cell.symbol === next.symbol && (!intraday || INTERVAL_META[cell.interval].intraday);
  updateActiveCell(keepInterval ? { symbol: next.symbol } : { symbol: next.symbol, interval: next.interval });
  // A maximized dock hides the charts, and on a phone so does any open panel.
  if (isPhoneWidth()) updateScreener({ open: false, maximized: false });
  else if (getState().screener.maximized) updateScreener({ maximized: false });
}

export function clearChartTrade() {
  if (trade) set(null);
}

/** A drag or a nudge moved the levels. */
export function setChartTradeLevels(levels: TradeLevels) {
  if (trade && !sameLevels(trade, levels)) set({ ...trade, ...levels });
}

/** Back to the card's levels. */
export function resetChartTrade() {
  if (trade) set({ ...trade, ...trade.original });
}
