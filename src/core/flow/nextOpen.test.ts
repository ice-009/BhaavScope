import { describe, expect, it } from "vitest";
import { nextSessionOpen, sessionOpenAt } from "./nextOpen";

const day = (iso: string) => Date.parse(`${iso}T00:00:00Z`);
const ist = (iso: string, hhmm: string) => Date.parse(`${iso}T${hhmm}:00+05:30`);

describe("nextSessionOpen", () => {
  it("is 09:15 IST on the day key", () => {
    expect(sessionOpenAt(day("2026-12-16"))).toBe(ist("2026-12-16", "09:15"));
  });

  it("is today before the open, else the next trading day", () => {
    // Wednesday 16 Dec 2026.
    expect(nextSessionOpen(ist("2026-12-16", "08:00"), null)).toBe(ist("2026-12-16", "09:15"));
    expect(nextSessionOpen(ist("2026-12-16", "16:00"), null)).toBe(ist("2026-12-17", "09:15"));
    // Friday evening → Monday.
    expect(nextSessionOpen(ist("2026-12-18", "16:00"), null)).toBe(ist("2026-12-21", "09:15"));
  });

  it("skips a holiday in the calendar, and assumes weekdays past its last day", () => {
    const calendar = new Set([day("2026-12-16"), day("2026-12-18")]); // the 17th is a holiday
    expect(nextSessionOpen(ist("2026-12-16", "16:00"), calendar)).toBe(ist("2026-12-18", "09:15"));
    expect(nextSessionOpen(ist("2026-12-18", "16:00"), calendar)).toBe(ist("2026-12-21", "09:15"));
  });
});
