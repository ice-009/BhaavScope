import type { Bar } from "@/core/types";

// The watchlist's details (as on TradingView's): performance over 1W … 1Y, the
// 52-week range and the 30-day average volume, from daily bars (UTC midnight of
// each IST trade date) and, when there is one, the live price.

export type PerformancePeriod = "1W" | "1M" | "3M" | "6M" | "YTD" | "1Y";
export const PERFORMANCE_PERIODS: PerformancePeriod[] = ["1W", "1M", "3M", "6M", "YTD", "1Y"];

const DAY_MS = 24 * 60 * 60 * 1000;

/** The date (UTC midnight) a period starts at, counted back from the last bar's date. */
export function periodStart(period: PerformancePeriod, last: number): number {
  const day = new Date(last);
  const [year, month, date] = [day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate()];
  const monthsBack = (months: number) => {
    const end = new Date(Date.UTC(year, month - months + 1, 0)).getUTCDate();
    return Date.UTC(year, month - months, Math.min(date, end));
  };
  switch (period) {
    case "1W":
      return last - 7 * DAY_MS;
    case "1M":
      return monthsBack(1);
    case "3M":
      return monthsBack(3);
    case "6M":
      return monthsBack(6);
    case "YTD":
      // From the last close of the year before.
      return Date.UTC(year, 0, 1) - DAY_MS;
    case "1Y":
      return monthsBack(12);
  }
}

/**
 * % change over each period: from the close of the last bar on or before the period's
 * start to `price` (the live price, else the last close). Null where the history is
 * shorter than the period.
 */
export function performance(bars: readonly Bar[], price?: number): Record<PerformancePeriod, number | null> {
  const result = Object.fromEntries(PERFORMANCE_PERIODS.map((period) => [period, null])) as Record<PerformancePeriod, number | null>;
  const last = bars[bars.length - 1];
  if (!last) return result;
  const now = price ?? last.close;
  for (const period of PERFORMANCE_PERIODS) {
    const start = periodStart(period, last.time);
    let base: Bar | null = null;
    for (let index = bars.length - 1; index >= 0; index -= 1) {
      if (bars[index].time <= start) {
        base = bars[index];
        break;
      }
    }
    if (base && base.close > 0) result[period] = ((now - base.close) / base.close) * 100;
  }
  return result;
}

/** High and low over the 52 weeks to the last bar (and the live price), null without bars. */
export function yearRange(bars: readonly Bar[], price?: number): { low: number; high: number } | null {
  const last = bars[bars.length - 1];
  if (!last) return null;
  const from = periodStart("1Y", last.time);
  let low = price ?? Infinity;
  let high = price ?? -Infinity;
  for (let index = bars.length - 1; index >= 0 && bars[index].time > from; index -= 1) {
    low = Math.min(low, bars[index].low);
    high = Math.max(high, bars[index].high);
  }
  return Number.isFinite(low) && Number.isFinite(high) ? { low, high } : null;
}

/** Mean volume of the last `days` daily bars with volume (indices have none: null). */
export function averageVolume(bars: readonly Bar[], days = 30): number | null {
  const recent = bars.slice(-days).filter((bar) => bar.volume > 0);
  return recent.length ? recent.reduce((sum, bar) => sum + bar.volume, 0) / recent.length : null;
}

/** Where a value sits between low and high, 0–100 (null for an empty range). */
export const rangePosition = (value: number, low: number, high: number): number | null =>
  high > low ? Math.min(100, Math.max(0, ((value - low) / (high - low)) * 100)) : null;
