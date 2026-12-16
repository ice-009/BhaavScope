import type { ChartTradeOverlay, Drawing, TradeLevel } from "@/chart/types";
import { tradeStats, type TradeLevels } from "@/chart/chartTrade";
import type { TradeCreateRequest } from "@/contracts/api";
import type { ChartInterval } from "@/core/market/intervals";

// Trade on chart (#163): what a TradeCard puts on the chart and what the
// floating bar works out from it. Pure (tested in chartTradeModel.test.ts):
// the builders turn a plan idea, an open position, a paper trade or a Flow
// setup into one ChartTrade; chartTradeSize sizes the levels as dragged with
// the same capital and risk the plan uses; the rest are small helpers for the
// bar's actions (journal entry, stop change, a saved drawing).

export type ChartTradeSource = "plan" | "position" | "paper" | "flow";

/** How "Log" records the trade in the journal: the request without the levels, the fill and the size. */
export type JournalTemplate = Omit<TradeCreateRequest, "plannedEntry" | "stop" | "target" | "entryPrice" | "lots" | "entryAt" | "entryTimeKnown" | "notes">;

export interface ChartTrade extends ChartTradeOverlay {
  /** One per card: a second "Show on chart" of the same card keeps the dragged levels. */
  key: string;
  symbol: string;
  source: ChartTradeSource;
  instrument: "cash" | "futures";
  /** The levels the card had: a drag is measured (and undone) against them. */
  original: TradeLevels;
  /** Futures lot size (null when unknown); cash trades in shares. */
  lot: number | null;
  /** The chart it opens on: daily for plan, positions and paper; 5-minute for Flow. */
  interval: ChartInterval;
  /** An open trade in the journal: a dropped stop or target is saved to it (the stop audited, #42). */
  tradeId?: string;
  /** The size already held (an open position or a paper trade): lots, or shares for cash. The bar shows its risk, not a new size. */
  held?: number | null;
  /** "Log" in the bar: present for an idea or setup not yet in the journal. */
  journal?: JournalTemplate | null;
  /** The research verdict the card shows (an evidence R, "Unproven"): it stays one glance away on the chart too. */
  flag?: { text: string; tone: "pos" | "neg" | "warn"; title: string } | null;
}

const EDIT_STOP_TARGET: readonly TradeLevel[] = ["stop", "target"];

/** A daily plan idea (#162 IdeaCard). Long futures; logging it is "I took it" with the levels on the chart. */
export function planIdeaTrade(idea: {
  symbol: string;
  screenId: string;
  entry: { kind: "close" | "buy-stop" | "btst"; price: number };
  stop: number;
  target: number | null;
  exitRule: string;
  holdSessions: number;
  size: { lot: number; status: string; lots: number };
}, screenName: string): ChartTrade {
  const levels = { entry: idea.entry.price, stop: idea.stop, target: idea.target };
  return {
    key: `plan:${idea.symbol}:${idea.screenId}`,
    symbol: idea.symbol,
    source: "plan",
    side: "long",
    instrument: "futures",
    ...levels,
    original: levels,
    label: idea.entry.kind === "buy-stop" ? `Buy above · ${screenName}` : screenName,
    editable: EDIT_STOP_TARGET,
    lot: idea.size.lot || null,
    interval: "1d",
    journal: {
      symbol: idea.symbol,
      screenId: idea.screenId,
      exitRule: idea.exitRule,
      holdSessions: idea.holdSessions,
      lotSize: idea.size.lot,
      entryKind: idea.entry.kind,
      planLots: idea.size.status === "ok" ? idea.size.lots : 0,
    },
  };
}

/** An open position from the journal: the fill is the entry; a dropped stop or target is saved. */
export function positionTrade(trade: {
  id: string;
  symbol: string;
  side: "long" | "short";
  instrument: "cash" | "futures";
  entryPrice: number;
  stop: number;
  target: number | null;
  lotSize: number;
  lots: number;
  status: "open" | "closed";
  source: "plan" | "flow";
}, setupName: string): ChartTrade {
  const levels = { entry: trade.entryPrice, stop: trade.stop, target: trade.target };
  const open = trade.status === "open";
  return {
    key: `position:${trade.id}`,
    symbol: trade.symbol,
    source: "position",
    side: trade.side,
    instrument: trade.instrument,
    ...levels,
    original: levels,
    label: `Fill · ${setupName}`,
    editable: open ? EDIT_STOP_TARGET : [],
    lot: trade.instrument === "cash" ? 1 : trade.lotSize,
    interval: trade.source === "flow" ? "5m" : "1d",
    tradeId: open ? trade.id : undefined,
    held: trade.lots,
  };
}

/** A paper trade in a replay: drawn as taken; a drag is a what-if (never saved: the replay grades the trade as taken). */
export function paperTrade(trade: { id: string; symbol: string; plannedEntry: number; stop: number; target: number | null; lots: number; lotSize: number; entryPrice: number | null }, screenName: string): ChartTrade {
  const levels = { entry: trade.entryPrice ?? trade.plannedEntry, stop: trade.stop, target: trade.target };
  return {
    key: `paper:${trade.id}`,
    symbol: trade.symbol,
    source: "paper",
    side: "long",
    instrument: "futures",
    ...levels,
    original: levels,
    label: `Paper · ${screenName}`,
    editable: EDIT_STOP_TARGET,
    lot: trade.lotSize,
    held: trade.lots,
    interval: "1d",
  };
}

/** A Flow setup (#131): Z, S1 and T1, its order block shaded; on the 5-minute chart. */
export function flowTrade(input: {
  symbol: string;
  side: "bull" | "bear";
  instrument: "cash" | "futures";
  ladder: { z: number; s1: number; targets: Array<{ price: number }> };
  block: { top: number; bottom: number; candleTime: number } | null;
  lot: number | null;
  /** The pick (or snapshot setup) it would be logged as; null when it can't be logged (already in the journal, an earlier day). */
  setupId: string | null;
}): ChartTrade {
  const levels = { entry: input.ladder.z, stop: input.ladder.s1, target: input.ladder.targets[0]?.price ?? null };
  const side = input.side === "bull" ? "long" : "short";
  return {
    key: `flow:${input.symbol}:${input.setupId ?? `${levels.entry}`}`,
    symbol: input.symbol,
    source: "flow",
    side,
    instrument: input.instrument,
    ...levels,
    original: levels,
    label: "Z · Flow",
    editable: EDIT_STOP_TARGET,
    zone: input.block ? { top: input.block.top, bottom: input.block.bottom, time: input.block.candleTime } : null,
    lot: input.instrument === "cash" ? 1 : input.lot,
    interval: "5m",
    journal: input.setupId
      ? { symbol: input.symbol, screenId: "flow", source: "flow", setupId: input.setupId, side, instrument: input.instrument, exitRule: "intraday", holdSessions: 1, lotSize: input.instrument === "cash" ? 1 : (input.lot ?? 1) }
      : null,
  };
}

// ── Sizing ──────────────────────────────────────────────────────────────────

export interface ChartTradeSize {
  /** Shares (cash) or lots (futures); null when it can't be sized (no lot size, no risk). */
  quantity: number | null;
  /** "3 lots", "120 sh", "None", "—". */
  text: string;
  /** Rupees lost at the stop with that size (before costs). */
  risk: number | null;
  /** The sentence behind the size. */
  title: string;
  warn: boolean;
}

const rupees = (value: number) => "₹" + Math.round(value).toLocaleString("en-IN");

/**
 * The size for the levels on the chart at the plan's risk: the most shares
 * (cash) or whole lots (futures) whose loss at the stop fits capital × risk %,
 * and whose value fits the capital (cash) or capital × the leverage cap (futures).
 */
export function chartTradeSize(input: { instrument: "cash" | "futures"; entry: number; stop: number; lot: number | null; capital: number; riskPct: number; leverage: number; held?: number | null }): ChartTradeSize {
  const perShare = Math.abs(input.entry - input.stop);
  // Already held: its size, and what it loses at the stop where the stop is now.
  if (input.held && input.held >= 1) {
    const cash = input.instrument === "cash";
    const shares = cash ? input.held : input.held * (input.lot ?? 0);
    const text = cash ? `${input.held} sh` : `${input.held} lot${input.held === 1 ? "" : "s"}`;
    if (!(shares > 0)) return { quantity: input.held, text, risk: null, title: "Lot size unknown", warn: false };
    return { quantity: input.held, text, risk: Math.round(shares * perShare * 100) / 100, title: `${cash ? "" : `${input.held} × ${input.lot} = `}${shares} shares lose ${rupees(shares * perShare)} at this stop`, warn: false };
  }
  const budget = (input.capital * input.riskPct) / 100;
  if (!(perShare > 0) || !(input.entry > 0) || !(budget > 0)) return { quantity: null, text: "—", risk: null, title: "No risk to size against", warn: true };
  const cap = input.instrument === "cash" ? input.capital : input.capital * input.leverage;
  const units = Math.floor(Math.min(budget / perShare, cap / input.entry));
  if (input.instrument === "cash") {
    if (units < 1) return { quantity: 0, text: "None", risk: null, title: `1 share risks ${rupees(perShare)}, above your ${rupees(budget)} risk`, warn: true };
    return { quantity: units, text: `${units} sh`, risk: units * perShare, title: `${units} shares lose ${rupees(units * perShare)} at the stop (${input.riskPct}% of ${rupees(input.capital)})`, warn: false };
  }
  if (!input.lot) return { quantity: null, text: "—", risk: null, title: "Lot size unknown", warn: true };
  const lots = Math.floor(units / input.lot);
  if (lots < 1) {
    const oneLot = perShare * input.lot;
    return {
      quantity: 0,
      text: "None",
      risk: null,
      title: oneLot > budget ? `1 lot risks ${rupees(oneLot)}, above your ${rupees(budget)} risk` : `1 lot is ${rupees(input.entry * input.lot)} of exposure, above capital × leverage (${rupees(cap)})`,
      warn: true,
    };
  }
  const risk = lots * input.lot * perShare;
  return { quantity: lots, text: `${lots} lot${lots === 1 ? "" : "s"}`, risk, title: `${lots} × ${input.lot} = ${lots * input.lot} shares lose ${rupees(risk)} at the stop (${input.riskPct}% of ${rupees(input.capital)})`, warn: false };
}

/** "₹4,378": the bar's risk at the stop. */
export const riskText = (risk: number) => rupees(risk);

/** The R:R as the bar shows it: "2.1R", "—" without a target. */
export function rrText(levels: TradeLevels): string {
  const rr = tradeStats(levels).rr;
  return rr === null ? "—" : `${rr.toFixed(1)}R`;
}

/** Which levels differ from the card's. */
export function changedLevels(trade: Pick<ChartTrade, "entry" | "stop" | "target" | "original">): TradeLevel[] {
  return (["entry", "stop", "target"] as const).filter((level) => trade[level] !== trade.original[level]);
}

/** The journal update for an open position after a drop: only what changed (the stop is audited server-side). */
export function positionUpdate(trade: Pick<ChartTrade, "stop" | "target" | "original">): { stop?: number; target?: number | null } | null {
  const patch: { stop?: number; target?: number | null } = {};
  if (trade.stop !== trade.original.stop) patch.stop = trade.stop;
  if (trade.target !== trade.original.target) patch.target = trade.target;
  return Object.keys(patch).length ? patch : null;
}

/**
 * "Log": the journal entry for the trade as planned (the card's levels, so
 * the record shows the plan), and the stop or target moved on the chart as an
 * edit after it, so the coach can tell a changed stop from the plan (#42).
 */
export function journalEntry(trade: ChartTrade, fill: number, quantity: number, at: number): { create: TradeCreateRequest; then: { stop?: number; target?: number | null } | null } | null {
  if (!trade.journal || !(fill > 0) || !(quantity >= 1)) return null;
  return {
    create: { ...trade.journal, plannedEntry: trade.original.entry, stop: trade.original.stop, target: trade.original.target, entryPrice: fill, lots: quantity, entryAt: at },
    then: positionUpdate(trade),
  };
}

/** "Save as drawing": the trade as a Long/Short Position drawing from the last bar, `bars` wide (it then shows on every timeframe). */
export function tradeDrawing(trade: Pick<ChartTrade, "side" | "entry" | "stop" | "target">, from: number, barMs: number, id: string, bars = 10): Drawing {
  const risk = Math.abs(trade.entry - trade.stop);
  const sign = trade.side === "long" ? 1 : -1;
  const end = from + bars * barMs;
  return {
    id,
    type: trade.side,
    color: "#2962ff",
    points: [
      { t: from, p: trade.entry },
      { t: end, p: trade.target ?? trade.entry + sign * 2 * risk },
      { t: end, p: trade.stop },
    ],
  };
}
