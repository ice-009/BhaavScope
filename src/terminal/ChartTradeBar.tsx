"use client";

import { useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import type { ChartTradeBox } from "@/chart/engine";
import type { TradeLevel } from "@/chart/types";
import { formatPrice } from "@/core/format";
import { Glyph, IconButton, Pill, cx } from "./kit";
import { Icons } from "./icons";
import { usePrefs } from "./uiPrefs";
import { addTradeAlerts } from "./Alerts";
import { openIdeaDialog } from "@/client/ideas";
import { liveHub } from "@/client/marketData";
import { changedLevels, chartTradeSize, riskText, rrText, type ChartTrade } from "./chartTradeModel";
import { clearChartTrade, resetChartTrade } from "./chartTradeStore";
import "./chartTrade.css";

// Trade on chart (#163): the small floating bar beside the R:R box, for
// thinking a trade through (nothing is ordered or recorded from here). The
// levels as chips (click or focus one, then ↑/↓ moves it a tick, Shift ten),
// the R:R, the size at your risk (or the size held) with rupees at risk, the
// card's research verdict, and icon actions: back to the card's levels,
// alerts, save as a drawing, and clear (Esc).

const LEVEL_NAME: Record<TradeLevel, string> = { stop: "Stop", entry: "Entry", target: "Target" };
const LEVEL_LETTER: Record<TradeLevel, string> = { stop: "S", entry: "E", target: "T" };
const BAR_HEIGHT = 36;
/** Clear of the level labels just outside the box (16 px pills, 3 px off their line). */
const GAP = 24;

export interface ChartTradeBarProps {
  trade: ChartTrade;
  box: ChartTradeBox;
  picked: TradeLevel | null;
  onPick(level: TradeLevel | null): void;
  onNudge(level: TradeLevel, steps: number): void;
  /** The last price on the chart (where the alerts' directions are measured from). */
  lastClose(): number | null;
  onSaveDrawing(): void;
}

export function ChartTradeBar({ trade, box, picked, onPick, onNudge, lastClose, onSaveDrawing }: ChartTradeBarProps) {
  const root = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(300);
  const [note, setNote] = useState<{ text: string; tone: "pos" | "neutral"; at: string } | null>(null);
  const capital = usePrefs((prefs) => prefs.capital);
  const riskPct = usePrefs((prefs) => prefs.riskPct);
  const leverage = usePrefs((prefs) => prefs.maxLeverage);
  const size = chartTradeSize({ instrument: trade.instrument, entry: trade.entry, stop: trade.stop, lot: trade.lot, capital, riskPct, leverage, held: trade.held });
  const changed = changedLevels(trade).length > 0;
  // A note (alerts set) holds only until a level moves.
  const moment = `${trade.stop}|${trade.target}`;

  useLayoutEffect(() => {
    const element = root.current;
    if (!element) return;
    const report = () => setWidth(element.offsetWidth);
    report();
    const observer = new ResizeObserver(report);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  // Under the box when there's room, else above it; its right edge on the box's, inside the plot.
  const left = Math.max(8, Math.min(box.right - width, box.plotWidth - width - 8));
  const below = box.bottom + GAP + BAR_HEIGHT <= box.plotHeight - 4;
  const top = below ? box.bottom + GAP : Math.max(34, box.top - GAP - BAR_HEIGHT);

  const onLevelKey = (level: TradeLevel) => (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
    event.preventDefault();
    event.stopPropagation();
    onNudge(level, (event.key === "ArrowUp" ? 1 : -1) * (event.shiftKey ? 10 : 1));
  };

  const setAlerts = async () => {
    const added = await addTradeAlerts(trade.symbol, trade.side, trade, lastClose() ?? trade.entry, trade.label.split(" · ").pop() ?? trade.symbol);
    setNote(added ? { text: `${added} alert${added === 1 ? "" : "s"} set`, tone: "pos", at: moment } : { text: "Alerts already set", tone: "neutral", at: moment });
  };

  const shown = note?.at === moment ? note : null;

  return (
    <div ref={root} className="tx-ctrade" role="toolbar" aria-label={`${trade.symbol} trade on chart`} style={{ left, top }} data-testid="chart-trade-bar" onPointerDown={(event) => event.stopPropagation()}>
      <div className="tx-ctrade-row">
        <span className="tx-ctrade-levels">
          {(["stop", "entry", "target"] as const).map((level) => {
            const price = trade[level];
            if (price === null) return null;
            const editable = trade.editable.includes(level);
            const name = `${LEVEL_NAME[level]} ${formatPrice(price)}`;
            return editable ? (
              <button
                key={level}
                type="button"
                className={cx("tx-ctrade-level", `is-${level}`, picked === level && "is-picked")}
                aria-pressed={picked === level}
                aria-label={name}
                title={`${name} · drag the line, or ↑/↓ to move a tick`}
                data-level={level}
                onClick={() => onPick(picked === level ? null : level)}
                onFocus={() => onPick(level)}
                onKeyDown={onLevelKey(level)}
              >
                <small>{LEVEL_LETTER[level]}</small>
                {formatPrice(price)}
              </button>
            ) : (
              <span key={level} className={cx("tx-ctrade-level", `is-${level}`, "is-fixed")} title={name}>
                <small>{LEVEL_LETTER[level]}</small>
                {formatPrice(price)}
              </span>
            );
          })}
        </span>
        {trade.target !== null && (
          <b className="tx-ctrade-rr" title="Reward to the target ÷ risk to the stop" data-testid="chart-trade-rr">
            {rrText(trade)}
          </b>
        )}
        <span className={cx("tx-ctrade-size", size.warn && "is-warn")} title={size.title} data-testid="chart-trade-size">
          {size.text}
          {size.risk !== null && <em className="tx-ctrade-risk"> · {riskText(size.risk)}</em>}
        </span>
        {trade.flag && (
          <Pill tone={trade.flag.tone} title={trade.flag.title}>
            {trade.flag.text}
          </Pill>
        )}
        {shown && (
          <span className={cx("tx-ctrade-note", `tone-${shown.tone}`)} role="status" title={shown.text}>
            {shown.text}
          </span>
        )}
        <span className="tx-ctrade-acts">
          {changed && <IconButton size="sm" label="Back to the card's levels" icon={<Icons.reset size={14} />} onClick={resetChartTrade} />}
          <IconButton size="sm" label="Set alerts at entry, stop and target" icon={<Glyph.bell size={14} />} onClick={() => void setAlerts()} />
          <IconButton size="sm" label="Save as an idea (tracked and scored, not traded)" icon={<Icons.star size={14} />} onClick={() => openIdeaDialog({ symbol: trade.symbol, side: trade.side === "long" ? "up" : "down", price: liveHub.getLatest(trade.symbol)?.ltp ?? trade.entry, entry: trade.entry, stop: trade.stop, target: trade.target, source: "chart" })} />
          <IconButton size="sm" label="Save as a drawing" icon={trade.side === "long" ? <Icons.long size={14} /> : <Icons.short size={14} />} onClick={onSaveDrawing} />
          <IconButton size="sm" label="Clear (Esc)" icon={<Glyph.close size={14} />} onClick={clearChartTrade} />
        </span>
      </div>
    </div>
  );
}
