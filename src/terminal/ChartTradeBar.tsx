"use client";

import { useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import type { ChartTradeBox } from "@/chart/engine";
import type { TradeLevel } from "@/chart/types";
import { formatPrice } from "@/core/format";
import { useTimeMachine } from "@/client/timeMachine";
import { Button, Glyph, IconButton, Pill, cx } from "./kit";
import { Icons } from "./icons";
import { usePrefs } from "./uiPrefs";
import { addTradeAlerts } from "./Alerts";
import { changedLevels, chartTradeSize, riskText, rrText, type ChartTrade } from "./chartTradeModel";
import { clearChartTrade, logChartTrade, resetChartTrade, useChartTrade } from "./chartTradeStore";
import "./chartTrade.css";

// Trade on chart (#163): the small floating bar beside the R:R box. The three
// levels as chips (click or focus one, then ↑/↓ moves it a tick, Shift ten),
// the R:R and the size at your risk, the card's research verdict, and four
// icon actions: alerts, log in journal (a short form), save as a drawing, and
// clear (Esc). A dropped stop on an open position says "Stop saved" here.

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
  const [logging, setLogging] = useState(false);
  const [note, setNote] = useState<{ text: string; tone: "pos" | "neg" | "neutral"; at: string } | null>(null);
  const status = useChartTrade((state) => state.status);
  const capital = usePrefs((prefs) => prefs.capital);
  const riskPct = usePrefs((prefs) => prefs.riskPct);
  const leverage = usePrefs((prefs) => prefs.maxLeverage);
  const size = chartTradeSize({ instrument: trade.instrument, entry: trade.entry, stop: trade.stop, lot: trade.lot, capital, riskPct, leverage, held: trade.held });
  const changed = changedLevels(trade).length > 0;
  // The journal holds real trades only: no Log while the Time Machine shows a past day.
  const pastDay = useTimeMachine((state) => state.asOf !== null);
  const canLog = Boolean(trade.journal) && !pastDay;
  // A note (alerts set) holds only until what happens next: a save, a moved level.
  const moment = `${status.kind}|${trade.stop}|${trade.target}`;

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
  const top = below ? box.bottom + GAP : Math.max(34, box.top - GAP - BAR_HEIGHT - (logging ? 44 : 0));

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

  const shown = (note?.at === moment ? note : null) ?? (status.kind === "saved" ? { text: status.text, tone: "pos" as const } : status.kind === "error" ? { text: status.text, tone: "neg" as const } : null);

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
        {status.kind === "saving" && <span className="tx-spinner tx-spinner-sm" aria-label="Saving" />}
        {shown && (
          <span className={cx("tx-ctrade-note", `tone-${shown.tone}`)} role="status" title={shown.text}>
            {shown.text}
          </span>
        )}
        <span className="tx-ctrade-acts">
          {changed && !trade.tradeId && <IconButton size="sm" label="Back to the card's levels" icon={<Icons.reset size={14} />} onClick={resetChartTrade} />}
          <IconButton size="sm" label="Set alerts at entry, stop and target" icon={<Glyph.bell size={14} />} onClick={() => void setAlerts()} />
          {canLog && <IconButton size="sm" label="Log in journal" icon={<Glyph.book size={14} />} pressed={logging} onClick={() => setLogging(!logging)} />}
          <IconButton size="sm" label="Save as a drawing" icon={trade.side === "long" ? <Icons.long size={14} /> : <Icons.short size={14} />} onClick={onSaveDrawing} />
          <IconButton size="sm" label="Clear (Esc)" icon={<Glyph.close size={14} />} onClick={clearChartTrade} />
        </span>
      </div>
      {logging && canLog && <LogForm trade={trade} quantity={size.quantity} onDone={() => setLogging(false)} />}
    </div>
  );
}

/** Fill and size, then Log: the trade goes into the journal as planned, a moved stop as an audited edit after it. */
function LogForm({ trade, quantity, onDone }: { trade: ChartTrade; quantity: number | null; onDone(): void }) {
  const [fill, setFill] = useState(String(trade.entry));
  const [units, setUnits] = useState(String(Math.max(1, quantity ?? 1)));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const cash = trade.instrument === "cash";
  return (
    <form
      className="tx-ctrade-log"
      aria-label={`Log ${trade.symbol} in the journal`}
      onSubmit={async (event) => {
        event.preventDefault();
        setBusy(true);
        setError(null);
        try {
          await logChartTrade(Number(fill), Number(units));
          onDone();
        } catch (err) {
          setError((err as Error).message);
        } finally {
          setBusy(false);
        }
      }}
    >
      <label>
        <small>Fill</small>
        <input className="tx-input tx-input-num" type="number" step="0.01" min="0" value={fill} onChange={(event) => setFill(event.target.value)} required />
      </label>
      <label>
        <small>{cash ? "Shares" : `Lots (${trade.lot ?? "?"})`}</small>
        <input className="tx-input tx-input-num" type="number" step="1" min="1" value={units} onChange={(event) => setUnits(event.target.value)} required />
      </label>
      <Button size="sm" variant="primary" type="submit" busy={busy}>
        Log
      </Button>
      {error && (
        <span className="tx-ctrade-note tone-neg" role="alert">
          {error}
        </span>
      )}
    </form>
  );
}
