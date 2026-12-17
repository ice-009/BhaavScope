import { DAY_MS, istParts, isWeekday } from "../market/session";
import { FLOW_SESSION } from "./types";

// When the next Flow session opens (09:15 IST), for the closed board's "Next
// board" line. Uses NSE's calendar where it reaches; past its last known day
// (the hub's calendar may only cover days already traded) it assumes weekdays.
// Pure.

const IST_OFFSET_MIN = 330;

/** Epoch ms of 09:15 IST on a day key (UTC midnight of the IST date). */
export const sessionOpenAt = (day: number) => day + (FLOW_SESSION.open - IST_OFFSET_MIN) * 60_000;

export function nextSessionOpen(now: number, calendar: ReadonlySet<number> | null, maxDays = 15): number | null {
  const { day, minutes } = istParts(now);
  const last = calendar && calendar.size ? Math.max(...calendar) : null;
  const trading = (key: number) => (calendar && last !== null && key <= last ? calendar.has(key) : isWeekday(key));
  if (minutes < FLOW_SESSION.open && trading(day)) return sessionOpenAt(day);
  for (let i = 1; i <= maxDays; i += 1) {
    const key = day + i * DAY_MS;
    if (trading(key)) return sessionOpenAt(key);
  }
  return null;
}
