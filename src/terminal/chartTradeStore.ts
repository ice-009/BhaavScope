import { useSyncExternalStore } from "react";
import { sameLevels, type TradeLevels } from "@/chart/chartTrade";
import { INTERVAL_META } from "@/core/market/intervals";
import { editTrade, takeTrade } from "@/client/planFeed";
import { isPhoneWidth } from "./breakpoints";
import { getState, updateActiveCell, updateScreener } from "./store";
import { journalEntry, positionUpdate, type ChartTrade } from "./chartTradeModel";

// Trade on chart (#163): the one trade drawn on the charts, from a TradeCard's
// "Show on chart". Kept in memory only (never with the drawings or in
// localStorage): it is a view of a card. Every chart showing the trade's
// symbol draws it; dragging a level updates it here, and for an open position
// a drop saves the stop or target to the journal.

export type ChartTradeStatus = { kind: "idle" } | { kind: "saving" } | { kind: "saved"; text: string } | { kind: "error"; text: string };

interface State {
  trade: ChartTrade | null;
  status: ChartTradeStatus;
}

let state: State = { trade: null, status: { kind: "idle" } };
const listeners = new Set<() => void>();

function set(next: Partial<State>) {
  state = { ...state, ...next };
  for (const listener of listeners) listener();
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export function useChartTrade<T>(select: (state: State) => T): T {
  return useSyncExternalStore(subscribe, () => select(state), () => select({ trade: null, status: { kind: "idle" } }));
}

export const getChartTrade = () => state.trade;

/**
 * Draw a card's trade on the active chart and open its stock there. The chart
 * keeps its timeframe when it already shows the stock (a Flow setup still
 * needs an intraday one); otherwise it opens on the trade's own. Showing the
 * same card again keeps levels dragged since.
 */
export function showTradeOnChart(trade: ChartTrade) {
  const current = state.trade;
  const keep = current && current.key === trade.key && sameLevels(current.original, trade.original);
  set({ trade: keep ? { ...trade, entry: current.entry, stop: current.stop, target: current.target } : trade, status: { kind: "idle" } });
  const cell = getState().cells[getState().activeCell];
  const intraday = INTERVAL_META[trade.interval].intraday;
  const keepInterval = cell.symbol === trade.symbol && (!intraday || INTERVAL_META[cell.interval].intraday);
  updateActiveCell(keepInterval ? { symbol: trade.symbol } : { symbol: trade.symbol, interval: trade.interval });
  // A maximized dock hides the charts, and on a phone so does any open panel.
  if (isPhoneWidth()) updateScreener({ open: false, maximized: false });
  else if (getState().screener.maximized) updateScreener({ maximized: false });
}

export function clearChartTrade() {
  if (state.trade) set({ trade: null, status: { kind: "idle" } });
}

/** A drag or a nudge moved the levels. */
export function setChartTradeLevels(levels: TradeLevels) {
  const trade = state.trade;
  if (!trade || sameLevels(trade, levels)) return;
  set({ trade: { ...trade, ...levels }, status: state.status.kind === "saving" ? state.status : { kind: "idle" } });
}

/** Back to the card's levels. */
export function resetChartTrade() {
  const trade = state.trade;
  if (trade) set({ trade: { ...trade, ...trade.original }, status: { kind: "idle" } });
}

/**
 * After a drop: an open position saves what changed to the journal (the
 * server audits a stop change, #42). On an error the levels go back to the
 * journal's and the bar says why.
 */
export async function commitChartTrade(): Promise<void> {
  const trade = state.trade;
  if (!trade?.tradeId) return;
  const patch = positionUpdate(trade);
  if (!patch) return;
  set({ status: { kind: "saving" } });
  try {
    await editTrade(trade.tradeId, patch);
    if (state.trade?.key !== trade.key) return;
    const saved = { entry: state.trade.original.entry, stop: patch.stop ?? state.trade.original.stop, target: patch.target !== undefined ? patch.target : state.trade.original.target };
    set({ trade: { ...state.trade, original: saved }, status: { kind: "saved", text: patch.stop !== undefined ? "Stop saved" : "Target saved" } });
  } catch (error) {
    if (state.trade?.key !== trade.key) return;
    set({ trade: { ...state.trade, ...state.trade.original }, status: { kind: "error", text: (error as Error).message || "Couldn't save the change" } });
  }
}

/** "Log": record the trade in the journal as planned, then the moved stop or target as an audited edit. */
export async function logChartTrade(fill: number, quantity: number): Promise<void> {
  const trade = state.trade;
  if (!trade) return;
  const entry = journalEntry(trade, fill, quantity, Date.now());
  if (!entry) throw new Error("Enter the fill price and the size.");
  const created = await takeTrade(entry.create);
  if (entry.then) await editTrade(created.id, entry.then);
  // Now it is an open position: later drops save to it.
  if (state.trade?.key === trade.key) {
    const levels = { entry: trade.entry, stop: trade.stop, target: trade.target };
    set({ trade: { ...state.trade, journal: null, tradeId: created.id, entry: fill, original: { ...levels, entry: fill } }, status: { kind: "saved", text: "In your journal" } });
  }
}
