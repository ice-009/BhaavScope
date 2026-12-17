import { describe, expect, it } from "vitest";
import { RANGE_PRESETS, rangeStart } from "./ranges";

const MIN = 60_000;
const DAY = 24 * 60 * MIN;
/** 09:15 IST on an IST date (03:45 UTC). */
const open = (date: string) => Date.parse(`${date}T03:45:00Z`);
const daily = (date: string) => Date.parse(`${date}T00:00:00Z`);

/** Five-minute bars over the given sessions, 09:15–15:25 IST. */
function intraday(dates: string[]): number[] {
  return dates.flatMap((date) => Array.from({ length: 75 }, (_, i) => open(date) + i * 5 * MIN));
}

describe("rangeStart", () => {
  const sessions = ["2026-11-06", "2026-11-09", "2026-11-10", "2026-11-11", "2026-11-12", "2026-11-13"];
  const bars = intraday(sessions);

  it("1D starts at the last session's first bar, 5D five sessions back", () => {
    expect(rangeStart("1D", bars)).toBe(open("2026-11-13"));
    expect(rangeStart("5D", bars)).toBe(open("2026-11-09"));
  });

  it("returns the first bar when there are fewer sessions than asked for", () => {
    const two = intraday(["2026-11-12", "2026-11-13"]);
    expect(rangeStart("5D", two)).toBe(two[0]);
  });

  it("counts calendar months and years back from the last bar's IST date", () => {
    const days = Array.from({ length: 800 }, (_, i) => daily("2024-09-01") + i * DAY);
    const last = days[days.length - 1]; // 2026-11-09
    expect(new Date(last).toISOString().slice(0, 10)).toBe("2026-11-09");
    expect(rangeStart("1M", days)).toBe(daily("2026-10-09"));
    expect(rangeStart("3M", days)).toBe(daily("2026-08-09"));
    expect(rangeStart("6M", days)).toBe(daily("2026-05-09"));
    expect(rangeStart("1Y", days)).toBe(daily("2025-11-09"));
    expect(rangeStart("YTD", days)).toBe(daily("2026-01-01"));
    // Not that much history: the first bar.
    expect(rangeStart("5Y", days)).toBe(days[0]);
    expect(rangeStart("All", days)).toBe(days[0]);
  });

  it("clamps to the month's end (31 March, one month back from 31 March is 28 February … and skips to the next bar)", () => {
    const days = Array.from({ length: 60 }, (_, i) => daily("2026-02-01") + i * DAY).filter((time) => time <= daily("2026-03-31"));
    expect(rangeStart("1M", days)).toBe(daily("2026-02-28"));
  });

  it("is null without bars", () => {
    expect(rangeStart("1D", [])).toBeNull();
  });

  it("has one interval per range, from minutes to months", () => {
    expect(RANGE_PRESETS.map((preset) => `${preset.id}:${preset.interval}`)).toEqual(["1D:1m", "5D:5m", "1M:30m", "3M:1h", "6M:2h", "YTD:1d", "1Y:1d", "5Y:1w", "All:1mo"]);
  });
});
