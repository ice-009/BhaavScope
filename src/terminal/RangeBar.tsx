"use client";

import { useSyncExternalStore } from "react";
import { RANGE_PRESETS } from "@/chart/ranges";
import { INTERVAL_META } from "@/core/market/intervals";
import { useApiUsage } from "@/client/usageFeed";
import { END_OF_DAY_INTRADAY_HINT } from "./endOfDay";
import { pickRange } from "./rangePicks";
import { engines, getState, updateActiveCell, useTerminal } from "./store";

// The bar under the charts, as on TradingView: date ranges (each in an interval that
// suits it), then the exchange clock, and the active chart's log and auto scale.

const clock = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false });

/** The time to the second: a one-second ticker shared by every clock on the page. */
function subscribeSeconds(listener: () => void) {
  const timer = window.setInterval(listener, 1000);
  return () => window.clearInterval(timer);
}
const currentSecond = () => Math.floor(Date.now() / 1000);

function Clock() {
  // null on the server and the first paint, so the markup matches before the clock starts.
  const second = useSyncExternalStore(subscribeSeconds, currentSecond, () => null);
  return (
    <span className="tx-rangebar-clock" title="Exchange time (IST)">
      {second === null ? "" : `${clock.format(second * 1000)} (UTC+5:30)`}
    </span>
  );
}

export function RangeBar() {
  const scaleMode = useTerminal((state) => state.cells[state.activeCell]?.scaleMode ?? "linear");
  const endOfDay = useApiUsage()?.hub.endOfDay ?? false;
  return (
    <div className="tx-rangebar" role="toolbar" aria-label="Date range">
      <div className="tx-rangebar-ranges">
        {RANGE_PRESETS.map((preset) => {
          const off = endOfDay && INTERVAL_META[preset.interval].intraday;
          return (
            <button type="button" key={preset.id} className="tx-rangebar-btn" title={off ? `${preset.title}: ${END_OF_DAY_INTRADAY_HINT}` : preset.title} disabled={off} onClick={() => pickRange(preset.id)}>
              {preset.id}
            </button>
          );
        })}
      </div>
      <span className="tx-rangebar-spacer" />
      <Clock />
      <span className="tx-rangebar-sep" aria-hidden />
      <button
        type="button"
        className={`tx-rangebar-btn ${scaleMode === "log" ? "is-on" : ""}`}
        aria-pressed={scaleMode === "log"}
        title="Log scale"
        onClick={() => updateActiveCell({ scaleMode: scaleMode === "log" ? "linear" : "log" })}
      >
        log
      </button>
      <button type="button" className="tx-rangebar-btn" title="Auto (fits the data to the screen)" onClick={() => engines.get(getState().activeCell)?.resetView()}>
        auto
      </button>
    </div>
  );
}
