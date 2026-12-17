import type { ChartInterval } from "@/core/market/intervals";

// The date-range bar under the chart (TradingView's "1D 5D 1M … All"): each range
// picks an interval that suits it and shows the bars from its start to the last bar.

export type RangeId = "1D" | "5D" | "1M" | "3M" | "6M" | "YTD" | "1Y" | "5Y" | "All";

export interface RangePreset {
  id: RangeId;
  /** The interval the range is shown in. */
  interval: ChartInterval;
  title: string;
}

export const RANGE_PRESETS: RangePreset[] = [
  { id: "1D", interval: "1m", title: "1 day in 1 minute intervals" },
  { id: "5D", interval: "5m", title: "5 days in 5 minute intervals" },
  { id: "1M", interval: "30m", title: "1 month in 30 minute intervals" },
  { id: "3M", interval: "1h", title: "3 months in 1 hour intervals" },
  { id: "6M", interval: "2h", title: "6 months in 2 hour intervals" },
  { id: "YTD", interval: "1d", title: "Year to date in 1 day intervals" },
  { id: "1Y", interval: "1d", title: "1 year in 1 day intervals" },
  { id: "5Y", interval: "1w", title: "5 years in 1 week intervals" },
  { id: "All", interval: "1mo", title: "All data in 1 month intervals" },
];

export const RANGE_PRESET = Object.fromEntries(RANGE_PRESETS.map((preset) => [preset.id, preset])) as Record<RangeId, RangePreset>;

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

/** The IST calendar date of a bar time, as a UTC-midnight ms key. */
const istDay = (time: number) => Math.floor((time + IST_OFFSET_MS) / DAY_MS) * DAY_MS;

/** UTC midnight of the IST date `months` before the IST date of `time` (the day clamped to the month's end). */
function monthsBefore(time: number, months: number): number {
  const day = new Date(istDay(time));
  const year = day.getUTCFullYear();
  const month = day.getUTCMonth() - months;
  const last = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return Date.UTC(year, month, Math.min(day.getUTCDate(), last));
}

/**
 * The time of the first bar a range shows, from the bars' times (ascending, ms; bar times
 * are their open time, daily bars at UTC midnight of their IST date). The calendar ranges
 * count back from the last bar's IST date; 1D and 5D are the last 1 and 5 sessions; All
 * is the first bar. Null without bars.
 */
export function rangeStart(id: RangeId, times: readonly number[]): number | null {
  if (!times.length) return null;
  const last = times[times.length - 1];
  const fromDay = (start: number) => times.find((time) => istDay(time) >= start) ?? last;
  switch (id) {
    case "1D":
    case "5D": {
      const sessions = id === "1D" ? 1 : 5;
      let seen = 0;
      let current = Number.NaN;
      for (let index = times.length - 1; index >= 0; index -= 1) {
        const day = istDay(times[index]);
        if (day !== current) {
          if (seen === sessions) return times[index + 1];
          current = day;
          seen += 1;
        }
      }
      return times[0];
    }
    case "1M":
      return fromDay(monthsBefore(last, 1));
    case "3M":
      return fromDay(monthsBefore(last, 3));
    case "6M":
      return fromDay(monthsBefore(last, 6));
    case "1Y":
      return fromDay(monthsBefore(last, 12));
    case "5Y":
      return fromDay(monthsBefore(last, 60));
    case "YTD":
      return fromDay(Date.UTC(new Date(istDay(last)).getUTCFullYear(), 0, 1));
    case "All":
      return times[0];
  }
}
