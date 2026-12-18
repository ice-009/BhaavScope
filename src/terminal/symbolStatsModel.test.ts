import { describe, expect, it } from "vitest";
import type { Bar } from "@/core/types";
import { averageVolume, performance, periodStart, rangePosition, yearRange } from "./symbolStatsModel";

const DAY = 24 * 60 * 60 * 1000;
const day = (date: string) => Date.parse(`${date}T00:00:00Z`);
/** Daily bars from `from`, every calendar day, closing at 100 + the day's index. */
function bars(from: string, count: number, volume = 1000): Bar[] {
  return Array.from({ length: count }, (_, i) => {
    const close = 100 + i;
    return { time: day(from) + i * DAY, open: close, high: close + 2, low: close - 2, close, volume };
  });
}

describe("periodStart", () => {
  const last = day("2026-11-13");
  it("counts weeks, months and years back from the last bar's date", () => {
    expect(periodStart("1W", last)).toBe(day("2026-11-06"));
    expect(periodStart("1M", last)).toBe(day("2026-10-13"));
    expect(periodStart("3M", last)).toBe(day("2026-08-13"));
    expect(periodStart("6M", last)).toBe(day("2026-05-13"));
    expect(periodStart("1Y", last)).toBe(day("2025-11-13"));
    expect(periodStart("YTD", last)).toBe(day("2025-12-31"));
  });
  it("clamps to the end of a shorter month", () => {
    expect(periodStart("1M", day("2026-03-31"))).toBe(day("2026-02-28"));
  });
});

describe("performance", () => {
  const series = bars("2025-11-01", 378); // to 2026-11-13
  it("measures from the last close on or before each period's start", () => {
    const result = performance(series);
    const last = series[series.length - 1].close; // 477
    const closeOn = (date: string) => series.find((bar) => bar.time === day(date))!.close;
    expect(result["1W"]).toBeCloseTo(((last - closeOn("2026-11-06")) / closeOn("2026-11-06")) * 100);
    expect(result["1Y"]).toBeCloseTo(((last - closeOn("2025-11-13")) / closeOn("2025-11-13")) * 100);
    expect(result.YTD).toBeCloseTo(((last - closeOn("2025-12-31")) / closeOn("2025-12-31")) * 100);
  });
  it("uses the live price when given, and is null where history is short", () => {
    const short = bars("2026-10-01", 44);
    const result = performance(short, 200);
    expect(result["1W"]).toBeCloseTo(((200 - short[short.length - 8].close) / short[short.length - 8].close) * 100);
    expect(result["3M"]).toBeNull();
    expect(result["1Y"]).toBeNull();
    expect(performance([])["1M"]).toBeNull();
  });
});

describe("yearRange and averageVolume", () => {
  it("takes the 52-week high and low, with the live price", () => {
    const series = bars("2025-01-01", 682); // to 2026-11-13: the last year is 2025-11-14 … 2026-11-13
    const range = yearRange(series)!;
    const inYear = series.filter((bar) => bar.time > day("2025-11-13"));
    expect(range.low).toBe(Math.min(...inYear.map((bar) => bar.low)));
    expect(range.high).toBe(Math.max(...inYear.map((bar) => bar.high)));
    expect(yearRange(series, 5000)!.high).toBe(5000);
    expect(yearRange([])).toBeNull();
  });
  it("averages the last 30 days' volume; indices (no volume) have none", () => {
    const series = [...bars("2026-01-01", 40, 500).slice(0, 10), ...bars("2026-02-01", 30, 2000)];
    expect(averageVolume(series)).toBe(2000);
    expect(averageVolume(bars("2026-01-01", 30, 0))).toBeNull();
  });
  it("places a value within a range", () => {
    expect(rangePosition(15, 10, 20)).toBe(50);
    expect(rangePosition(25, 10, 20)).toBe(100);
    expect(rangePosition(10, 10, 10)).toBeNull();
  });
});
