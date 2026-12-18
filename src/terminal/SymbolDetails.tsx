"use client";

import { useEffect, useState } from "react";
import { formatCompact, formatPrice } from "@/core/format";
import type { Bar } from "@/core/types";
import { isMarketOpen } from "@/core/market/session";
import { fetchHistory, getSymbolInfo, type Quote, type SymbolInfo } from "@/client/marketData";
import { useAsOfKey } from "@/client/timeMachine";
import { cx, toneOf } from "./kit";
import { PERFORMANCE_PERIODS, averageVolume, performance, rangePosition, yearRange } from "./symbolStatsModel";
import { SymbolLogo } from "./SymbolLogo";
import "./shell.css";

// The charted stock's details, laid out as TradingView's watchlist details: name and
// exchange, the price large with the day's change, the market's state, the day's and
// the 52-week range, performance tiles (1W … 1Y) and key stats. Under the watchlist,
// and in the Details side panel.

const historyCache = new Map<string, Promise<Bar[]>>();

/** Daily bars for the stats, once per symbol and Time Machine day. */
function dailyBars(symbol: string, asOf: string): Promise<Bar[]> {
  const key = `${symbol}|${asOf}`;
  let pending = historyCache.get(key);
  if (!pending) {
    pending = fetchHistory(symbol, "1d")
      .then((result) => result.bars)
      .catch(() => {
        historyCache.delete(key);
        return [];
      });
    historyCache.set(key, pending);
  }
  return pending;
}

function useDaily(symbol: string): Bar[] | null {
  const asOf = useAsOfKey();
  const [state, setState] = useState<{ key: string; bars: Bar[] } | null>(null);
  const key = `${symbol}|${asOf}`;
  useEffect(() => {
    let cancelled = false;
    dailyBars(symbol, asOf).then((bars) => !cancelled && setState({ key: `${symbol}|${asOf}`, bars }));
    return () => {
      cancelled = true;
    };
  }, [symbol, asOf]);
  return state?.key === key ? state.bars : null;
}

function useSymbolInfo(symbol: string): SymbolInfo | null {
  const [info, setInfo] = useState<SymbolInfo | null>(null);
  useEffect(() => {
    let cancelled = false;
    getSymbolInfo(symbol)
      .then((result) => !cancelled && setInfo(result))
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [symbol]);
  return info?.symbol === symbol ? info : null;
}

const signedPct = (value: number) => `${value >= 0 ? "+" : ""}${value.toFixed(2)}%`;

/** A low — marker — high bar, as TradingView draws the day's and the 52-week range. */
function RangeBar({ label, low, high, value }: { label: string; low: number; high: number; value: number }) {
  const at = rangePosition(value, low, high);
  return (
    <div className="tx-sd-range">
      <div className="tx-sd-range-track">
        <div className="tx-sd-range-fill" style={{ width: `${at ?? 0}%` }} />
        {at !== null && <span className="tx-sd-range-marker" style={{ left: `${at}%` }} />}
      </div>
      <div className="tx-sd-range-labels">
        <span>{formatPrice(low)}</span>
        <span>{label}</span>
        <span>{formatPrice(high)}</span>
      </div>
    </div>
  );
}

export function SymbolDetails({ symbol, quote }: { symbol: string; quote?: Quote }) {
  const info = useSymbolInfo(symbol);
  const bars = useDaily(symbol);
  const last = bars?.[bars.length - 1];
  const price = quote?.ltp ?? last?.close;
  const perf = bars?.length ? performance(bars, price) : null;
  const year = bars?.length ? yearRange(bars, price) : null;
  const avgVolume = bars ? averageVolume(bars) : null;
  const tone = quote ? toneOf(quote.ch) : "neutral";
  const live = Boolean(quote && !quote.delayed && !quote.asOf && isMarketOpen());

  return (
    <section className="tx-symcard tx-sd" aria-label={`${symbol} details`}>
      <header className="tx-sd-head">
        <SymbolLogo symbol={symbol} size="lg" />
        <div className="tx-sd-title">
          <strong>{symbol}</strong>
          <span>
            {info?.name ?? symbol} · {info?.exchange ?? "NSE"}
          </span>
        </div>
        <span className="tx-sd-type">{info?.type ?? "stock"}</span>
      </header>

      {price !== undefined ? (
        <div className="tx-sd-price">
          <strong>{formatPrice(price)}</strong>
          <span className="tx-sd-ccy">INR</span>
          {quote && (
            <>
              <span className={cx("tx-tone", `tone-${tone}`)}>{`${quote.ch >= 0 ? "+" : ""}${formatPrice(quote.ch)}`}</span>
              <span className={cx("tx-tone", `tone-${tone}`)}>{signedPct(quote.chp)}</span>
            </>
          )}
        </div>
      ) : (
        <p className="tx-symcard-wait">Waiting for a price…</p>
      )}
      <div className={cx("tx-sd-status", live && "is-open")}>
        <span className="tx-sd-dot" />
        {quote?.asOf ? "Time Machine: that day's close" : live ? "Market open" : quote?.delayed ? "Market closed · last stored price" : "Market closed"}
      </div>

      {quote && quote.high > 0 && <RangeBar label="Day's range" low={quote.low} high={quote.high} value={quote.ltp} />}
      {year && price !== undefined && <RangeBar label="52WK range" low={year.low} high={year.high} value={price} />}

      {perf && (
        <>
          <h4 className="tx-sd-heading">Performance</h4>
          <div className="tx-sd-perf">
            {PERFORMANCE_PERIODS.map((period) => {
              const value = perf[period];
              return (
                <div key={period} className={cx("tx-sd-tile", value !== null && (value >= 0 ? "is-up" : "is-down"))}>
                  <strong>{value === null ? "—" : signedPct(value)}</strong>
                  <span>{period}</span>
                </div>
              );
            })}
          </div>
        </>
      )}

      <h4 className="tx-sd-heading">Key stats</h4>
      <dl className="tx-sd-stats">
        {quote && (
          <>
            <div><dt>Open</dt><dd>{formatPrice(quote.open)}</dd></div>
            <div><dt>Previous close</dt><dd>{formatPrice(quote.prevClose)}</dd></div>
            <div><dt>Volume</dt><dd>{quote.volume > 0 ? formatCompact(quote.volume) : "—"}</dd></div>
          </>
        )}
        <div><dt>Average volume (30D)</dt><dd>{avgVolume !== null ? formatCompact(avgVolume) : "—"}</dd></div>
        {year && (
          <>
            <div><dt>52 week high</dt><dd>{formatPrice(year.high)}</dd></div>
            <div><dt>52 week low</dt><dd>{formatPrice(year.low)}</dd></div>
          </>
        )}
      </dl>
    </section>
  );
}
