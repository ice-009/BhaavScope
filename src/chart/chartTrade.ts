import { nseTickSize } from "@/core/market/ticks";
import type { ChartTradeOverlay, TradeLevel } from "./types";

// Trade on chart (#163): the pure geometry and rules behind a trade drawn from
// a TradeCard: levels kept on the right sides while they are dragged, nudges of
// one NSE tick, the R:R box right of the last bar and which line a pointer is
// on. The engine draws it (engine.ts drawChartTrade); the floating bar reads
// the same numbers (src/terminal/chartTradeModel.ts). Tested in chartTrade.test.ts.

export type TradeLevels = Pick<ChartTradeOverlay, "entry" | "stop" | "target">;

export const TRADE_LEVELS: readonly TradeLevel[] = ["stop", "entry", "target"];

/** Two decimals: prices are in rupees and paise. */
const paise = (value: number) => Math.round(value * 100) / 100;

/** The nearest price on the stock's own NSE tick (April 2025 bands). */
export function toTick(price: number): number {
  const tick = nseTickSize(price);
  return paise(Math.round(price / tick) * tick);
}

export const sameLevels = (a: TradeLevels, b: TradeLevels) => a.entry === b.entry && a.stop === b.stop && a.target === b.target;

/**
 * The levels after moving one of them to `price` (on the tick), kept valid:
 * the stop stays on the losing side of the entry and the target on the
 * winning side, at least one tick away; the entry stays between them.
 * Moving a missing target leaves the trade as it is.
 */
export function moveLevel(trade: Pick<ChartTradeOverlay, "side"> & TradeLevels, level: TradeLevel, price: number): TradeLevels {
  const { entry, stop, target } = trade;
  if (!Number.isFinite(price) || (level === "target" && target === null)) return { entry, stop, target };
  const long = trade.side === "long";
  const gap = nseTickSize(entry);
  const p = Math.max(gap, toTick(price));
  if (level === "stop") return { entry, target, stop: paise(long ? Math.min(p, entry - gap) : Math.max(p, entry + gap)) };
  if (level === "target") return { entry, stop, target: paise(long ? Math.max(p, entry + gap) : Math.min(p, entry - gap)) };
  // The entry: between the stop and the target (one tick in from each).
  const low = long ? stop + gap : target !== null ? target + gap : gap;
  const high = long ? (target !== null ? target - gap : Infinity) : stop - gap;
  return { stop, target, entry: low > high ? entry : paise(Math.min(high, Math.max(low, p))) };
}

/** One level moved by `steps` ticks of its own price (↑ = +1). */
export function nudgeLevel(trade: Pick<ChartTradeOverlay, "side"> & TradeLevels, level: TradeLevel, steps: number): TradeLevels {
  const price = trade[level];
  if (price === null) return { entry: trade.entry, stop: trade.stop, target: trade.target };
  return moveLevel(trade, level, price + steps * nseTickSize(price));
}

export interface TradeStats {
  /** Points from the entry to the stop (always ≥ 0). */
  risk: number;
  /** Points from the entry to the target; null without a target. */
  reward: number | null;
  /** Reward ÷ risk; null without a target or a risk. */
  rr: number | null;
  /** Signed % moves from the entry. */
  stopPct: number;
  targetPct: number | null;
}

export function tradeStats(trade: TradeLevels): TradeStats {
  const risk = Math.abs(trade.entry - trade.stop);
  const reward = trade.target === null ? null : Math.abs(trade.target - trade.entry);
  const pct = (price: number) => (trade.entry ? ((price - trade.entry) / trade.entry) * 100 : 0);
  return {
    risk,
    reward,
    rr: reward !== null && risk > 0 ? reward / risk : null,
    stopPct: pct(trade.stop),
    targetPct: trade.target === null ? null : pct(trade.target),
  };
}

/** The R:R box: a gap right of the last bar, as wide as the room allows. */
export const RR_BOX = { gap: 12, min: 56, max: 112, edge: 8 };

/**
 * The R:R box's x span. It starts just right of the last bar; when there's
 * too little room there (the last bar sits at the right edge, or past it), it
 * is pinned to the plot's right edge instead. Null when the plot is too narrow.
 */
export function rrBoxSpan(lastBarX: number, barSpacing: number, plotWidth: number): { left: number; right: number } | null {
  const limit = plotWidth - RR_BOX.edge;
  if (limit - RR_BOX.min < 0) return null;
  const start = Math.max(0, lastBarX + barSpacing / 2 + RR_BOX.gap);
  if (limit - start >= RR_BOX.min) return { left: start, right: start + Math.min(RR_BOX.max, limit - start) };
  return { left: limit - RR_BOX.min, right: limit };
}

/** The editable level whose line is nearest to `y` (within `tolerance` px), or null. */
export function levelAt(trade: ChartTradeOverlay, toY: (price: number) => number, y: number, tolerance = 5): TradeLevel | null {
  let best: TradeLevel | null = null;
  let bestDistance = tolerance;
  for (const level of trade.editable) {
    const price = trade[level];
    if (price === null) continue;
    const distance = Math.abs(toY(price) - y);
    if (distance <= bestDistance) {
      best = level;
      bestDistance = distance;
    }
  }
  return best;
}

/** "+2.31%", "−1.05%". */
export const signedPct = (value: number) => `${value >= 0 ? "+" : "−"}${Math.abs(value).toFixed(2)}%`;
