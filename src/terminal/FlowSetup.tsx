import { useCallback, useEffect, useRef, useState } from "react";
import { useSession } from "next-auth/react";
import { api } from "@/client/api";
import { createAlert } from "@/client/alertsFeed";
import { useFlowRequest } from "@/client/useFlowRequest";
import { useLotSize } from "@/client/lotsFeed";
import { alignment } from "@/core/flow/alignment";
import type { FlowBoard, FlowLadder, FlowRow, IntradaySetup } from "@/core/flow/types";
import type { Bar } from "@/core/types";
import { istParts } from "@/core/market/session";
import { usePrefs } from "./uiPrefs";
import { updateActiveCell, updateScreener } from "./store";
import { Button, Callout, Checks, Disclosure, EmptyState, Glyph, IconButton, InfoTip, Pill, ProgressRing, Section, Sparkline, Stat, StatRow, cx, passedCount, type CheckItem } from "./kit";
import { dayText, istTime, ladderLayout, ladderNames, lastPrice, num, passedLevels, pct, price, rankText, ruleText, setupChecks, statusCell } from "./flowModel";
import { flowSize } from "./flowSize";
import { ExplainButton } from "./AiExplain";
import { flowFacts } from "./aiFacts";
import { flowTrade } from "./chartTradeModel";
import { showTradeOnChart } from "./chartTradeStore";
import "./flowSetup.css";

// The setup popup for one Flow stock (#131; laid out after order-block.com's
// popup in the Flow UX rebuild). A native <dialog>, read top to bottom:
//   head   the stock, its sector and the board's time; the last price, the
//          day's move and its path; ‹ › to the next stock on the boards.
//   rule   RANK (percentile and place on its side) and RULE ("PICK ·
//          BULLISH #1" or "NOT PICKED · sector cap"), with Unproven.
//   stats  OB, Z and the stop, the two targets ahead, R:R to the second, VWAP,
//          the size at your Plan risk; two to a line.
//   chart  the 5-minute candles with the block and its zone, the labelled
//          levels, the levels met on the way (amber, dotted), VWAP (dashed),
//          earlier blocks unlabelled; the price ladder beside it.
//   read   the four-point alignment (stock, sector, breadth, VWAP); every
//          check behind a disclosure.
//   act    alert at Z, open the five-minute chart, ✦ Explain.
// Names are mirrored by side (ladderNames). Nothing here records a trade:
// BhaavScope is for tracking and ideas. A note kept only in this browser before
// #131 is shown, read-only, until removed.

export function FlowSetup({
  row,
  board,
  historical,
  onClose,
  onStep,
  position,
}: {
  row: FlowRow;
  board: FlowBoard;
  historical: boolean;
  onClose: () => void;
  /** Step to the previous (−1) or next (+1) stock on the boards. */
  onStep?: (delta: 1 | -1) => void;
  /** This stock's place among the stocks ‹ › step through. */
  position?: { index: number; total: number };
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = dialog.current;
    el?.showModal();
    return () => el?.close();
  }, []);
  const request = useCallback((signal: AbortSignal) => api.flowSetup(row.symbol, board.asOf, board.instrument, signal), [row.symbol, board.asOf, board.instrument]);
  const { data, error } = useFlowRequest(request);
  const detail = data?.status === "ready" && data.symbol === row.symbol ? data : null;
  const setup = detail?.setup ?? row.setup;
  const ladder = setup?.ladder ?? null;
  const names = ladderNames(row.side);
  const budget = usePrefs((p) => (p.capital * p.riskPct) / 100);
  const capital = usePrefs((p) => p.capital);
  const leverage = usePrefs((p) => p.maxLeverage);
  const { lot } = useLotSize(row.symbol);
  // Today's lot size doesn't apply to an earlier day's snapshot.
  const sizeLot = historical && board.day !== istParts().day ? null : lot;
  const size = flowSize({ instrument: board.instrument, ladder, budget, capital, leverage, lot: sizeLot });
  const riskSize = board.instrument === "futures" && !sizeLot && ladder ? "Lot size unavailable for this snapshot" : size.text;
  const status = statusCell(row, board.mode);
  const rule = ruleText(row);
  const checks = setupChecks(row, setup ?? null);
  const align = alignment(row, board.market);
  const alignItems: CheckItem[] = align.checks.map(({ label, state, detail }) => ({ label, state, detail }));
  const pick = board.picksToday.find((p) => p.symbol === row.symbol && p.blockId === setup?.active?.id);
  const bars = detail?.bars.filter((b) => istParts(b.time).day === board.day && b.time + 300000 <= board.asOf) ?? [];
  const last = bars.length ? bars[bars.length - 1].close : lastPrice(row);
  const reference = pick?.id ?? [board.day, board.instrument, row.symbol, setup?.active?.id ?? row.side].join("-");
  const { data: session, status: sessionStatus } = useSession();
  const email = session?.user?.email ?? null;
  const today = board.day === istParts().day;
  const move = row.strength.movePct;
  const rr = ladder ? (ladder.rr2 ?? ladder.rr1) : null;
  const block = setup?.active ?? null;
  // The setup on the chart (#163): Z, the stop, the first target and the block's zone on the 5-minute chart, to think it through.
  const showChart = () => {
    if (ladder) {
      showTradeOnChart({
        ...flowTrade({ symbol: row.symbol, side: row.side, instrument: board.instrument, ladder, block: block, lot: sizeLot }),
        flag: board.mode === "watch" ? { text: "Unproven", tone: "warn", title: "No proven edge: the research gate hasn't passed, so the board is a watch list." } : null,
      });
    } else {
      updateActiveCell({ symbol: row.symbol, interval: "5m" });
    }
    updateScreener({ open: false, maximized: false });
    onClose();
  };
  // ←/→ step to the previous / next stock while the popup is open (wherever focus is, except in a field).
  const stepRef = useRef(onStep);
  useEffect(() => {
    stepRef.current = onStep;
  }, [onStep]);
  useEffect(() => {
    const onKey = (event: globalThis.KeyboardEvent) => {
      const step = stepRef.current;
      if (!step || (event.key !== "ArrowLeft" && event.key !== "ArrowRight") || event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (target && (["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName) || target.isContentEditable || target.closest('[role="toolbar"], [role="tablist"], [role="group"]'))) return;
      event.preventDefault();
      step(event.key === "ArrowRight" ? 1 : -1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  return (
    <dialog
      className="flow-sheet"
      ref={dialog}
      aria-label={row.symbol + " setup"}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
    >
      <header className="flow-pop-head">
        <div className="flow-pop-title">
          <h2>{row.symbol}</h2>
          <span>
            {row.sector} · {dayText(board.day)} · {istTime(board.asOf)} IST
          </span>
        </div>
        <div className="flow-pop-price">
          <b>{price(last)}</b>
          <span className={cx("tx-tone", move > 0 ? "tone-pos" : move < 0 ? "tone-neg" : "tone-neutral")}>{pct(move, 2, true)}</span>
          <Sparkline values={row.spark} label="The day's path" tone={row.side === "bull" ? "pos" : "neg"} width={96} height={28} />
        </div>
        <div className="flow-pop-nav">
          {onStep && (
            <>
              <IconButton size="sm" label="Previous stock (←)" icon={<Glyph.chevronDown size={14} className="flow-pop-prev" />} onClick={() => onStep(-1)} />
              {position && (
                <span className="flow-pop-pos">
                  {position.index + 1}/{position.total}
                </span>
              )}
              <IconButton size="sm" label="Next stock (→)" icon={<Glyph.chevronDown size={14} className="flow-pop-next" />} onClick={() => onStep(1)} />
            </>
          )}
          <IconButton label="Close" icon={<Glyph.close size={16} />} onClick={onClose} />
        </div>
      </header>
      <div className="flow-sheet-body">
        <div className="flow-pop-rule">
          <span className="flow-pop-key">RANK</span>
          <b title={`Stronger than ${num(row.strength.percentile, 1)}% of the ${row.side === "bull" ? "bullish" : "bearish"} side`}>{rankText(row.strength)}</b>
          <span className="flow-pop-key">RULE</span>
          <Pill tone={rule.pick ? (row.side === "bull" ? "pos" : "neg") : "neutral"} solid={rule.pick} title={rule.title}>
            {rule.text}
          </Pill>
          {board.mode === "watch" && (
            <span className="flow-mode">
              <Pill tone="warn">Unproven</Pill>
              <InfoTip label="Why unproven">
                Watch list · No proven edge. The research gate hasn&apos;t passed for engine v{board.engineVersion}: these are the rule&apos;s setups, not buy or sell calls.
              </InfoTip>
            </span>
          )}
        </div>
        <dl className="flow-pop-stats">
          <PopStat label="OB" value={block ? `${price(block.bottom)} – ${price(block.top)}` : "–"} title={block ? `${block.side === "bull" ? "Bullish" : "Bearish"} block, ${block.state}` : "No live order block"} />
          <PopStat label="R:R" value={rr !== null ? `1 : ${rr.toFixed(1)}` : "–"} title={ladder?.rr2 !== null && ladder?.rr2 !== undefined ? `From ${names.zone} to ${names.targets[1]} against the risk to ${names.stop}, after costs (to ${names.targets[0]}: 1 : ${num(ladder.rr1, 1)})` : `To ${names.targets[0]}, after costs`} strong />
          <PopStat label={names.zone} value={price(ladder?.z)} title="The zone: the level the setup is built around" tone="accent" />
          <PopStat label={names.stop} value={price(ladder?.s1)} title="A settle beyond it and the setup is wrong" tone="neg" />
          <PopStat label={names.targets[0]} value={price(ladder?.targets[0]?.price)} title={ladder?.targets[0] ? `${ladder.targets[0].label}: the first level ahead` : "No level ahead"} tone="pos" />
          <PopStat label={names.targets[1]} value={price(ladder?.targets[1]?.price)} title={ladder?.targets[1] ? `${ladder.targets[1].label}: the second level ahead` : "No second level ahead"} tone="pos" />
          <PopStat label="VWAP" value={price(setup?.vwap?.value)} title={row.tags.vwapSide ? `Price ${row.tags.vwapSide} VWAP` : "No VWAP yet"} />
          <PopStat label="Size" value={ladder ? (size.quantity ? (board.instrument === "cash" ? `${size.quantity} sh` : `${size.quantity} lot${size.quantity === 1 ? "" : "s"}`) : "None") : "–"} title={`${riskSize} at your Plan risk (₹${price(budget)})`} />
        </dl>
        <div className="flow-sheet-grid">
          <Section title="5-minute" variant="plain" meta={ladder ? `${board.instrument} · ${pct(ladder.costPct)} round trip` : undefined}>
            {detail ? (
              <SetupChart bars={bars} setup={detail.setup} side={row.side} />
            ) : (
              <EmptyState compact kind={error || data?.status === "error" ? "error" : data ? "empty" : "loading"} title={data || error ? "No chart" : "Loading candles"}>
                {error ?? (data?.status === "unavailable" ? data.reason : data?.status === "error" ? data.error : undefined)}
              </EmptyState>
            )}
          </Section>
          <Section title="Ladder" variant="plain">
            {ladder ? <PriceLadder ladder={ladder} last={last} /> : <EmptyState compact title="No entry ladder" />}
          </Section>
        </div>
        <Section
          title="Alignment"
          variant="plain"
          info="Four reads that lean the same way or not: the stock strong on its side, its sector, the market's breadth, and price on the trade's side of VWAP. Four of four is the cleanest; it doesn't change the board or the picks."
          meta={<ProgressRing value={align.passed} max={align.of} label={`${align.passed} of ${align.of} align`} tone={align.passed === align.of ? "pos" : align.passed >= 3 ? "warn" : "neutral"} />}
        >
          <Checks items={alignItems} label="Alignment" />
        </Section>
        <Disclosure summary={`All checks · ${passedCount(checks)} of ${checks.length}`}>
          <p className="flow-lede" title={status.title}>
            {status.label}
          </p>
          <Checks items={checks} label="Setup checks" />
          <StatRow className="flow-sheet-stats">
            <Stat label="Risk budget" value={`₹${price(budget)}`} sub="before open positions" />
            <Stat
              label="Daily averages"
              value={
                <span className="flow-trend">
                  {Object.entries(row.tags.dailyTrend).map(([key, above]) => (
                    <Pill key={key} tone={above === null ? "neutral" : above ? "pos" : "neg"} title={`${key.slice(5)}-day average: ${above === null ? "unknown" : above ? "price above" : "price below"}`}>
                      {key.slice(5)}d {above === null ? "–" : above ? "▲" : "▼"}
                    </Pill>
                  ))}
                </span>
              }
            />
          </StatRow>
        </Disclosure>
        {sessionStatus !== "loading" && <LegacyNote key={reference} storageKey={legacyKey(email, reference)} />}
        <div className="tx-toolbar flow-pop-actions">
          {!historical && <AlertAtZ key={`${row.side}:${row.symbol}`} row={row} ladder={ladder} email={email} today={today} />}
          {!historical && (
            <Button icon={<Glyph.chart size={14} />} onClick={showChart}>
              {ladder ? "Show on chart" : "Open five-minute chart"}
            </Button>
          )}
          {ladder && <ExplainButton symbol={row.symbol} kind="flow" asOf={board.asOf} facts={() => flowFacts({ ...row, setup: setup ?? null }, board, checks, size, status.label)!} />}
        </div>
      </div>
    </dialog>
  );
}

function PopStat({ label, value, title, tone, strong }: { label: string; value: string; title?: string; tone?: "pos" | "neg" | "accent"; strong?: boolean }) {
  return (
    <div className="flow-pop-stat" title={title}>
      <dt className={tone && `is-${tone}`}>{label}</dt>
      <dd className={cx(strong && "is-strong")}>{value}</dd>
    </div>
  );
}

/** The vertical price ladder: the zone, the stop and the targets on one price scale, risk and reward bands, and the last price. */
function PriceLadder({ ladder, last }: { ladder: FlowLadder; last: number | null }) {
  const { marks, lastY } = ladderLayout(ladder, last);
  const at = (key: string) => marks.find((m) => m.key === key);
  const z = at("z")!;
  const s1 = at("s1")!;
  const t1 = at("t1");
  const band = (a: number, b: number) => ({ top: `${Math.min(a, b) * 100}%`, height: `${Math.abs(a - b) * 100}%` });
  const summary = [...marks.map((m) => `${m.name} ${price(m.price)}`), ...(last !== null ? [`last ${price(last)}`] : [])].join(", ");
  return (
    <div className="flow-ladder" role="img" aria-label={`Price ladder: ${summary}`}>
      <div className="flow-ladder-scale">
        <span className="flow-ladder-rail">
          {t1 && <span className="flow-ladder-band is-reward" style={band(z.y, t1.y)} />}
          <span className="flow-ladder-band is-risk" style={band(z.y, s1.y)} />
          {marks.map((m) => (
            <span key={m.key} className={`flow-ladder-tick is-${m.kind}`} style={{ top: `${m.y * 100}%` }} />
          ))}
          {lastY !== null && last !== null && (
            <>
              <span className="flow-ladder-now" style={{ top: `${lastY * 100}%` }} />
              <span className="flow-ladder-last" style={{ top: `${lastY * 100}%` }}>
                {price(last)}
              </span>
            </>
          )}
        </span>
        <span className="flow-ladder-labels">
          {marks.map((m) => (
            <span key={m.key} className={`flow-ladder-label is-${m.kind}`} style={{ top: `${m.labelY * 100}%` }}>
              <b>{m.name}</b>
              <span className="flow-ladder-price">{price(m.price)}</span>
              <small>{m.kind === "target" ? `${m.detail}${m.rr === null ? "" : ` · ${num(m.rr, 1)}R`}` : m.detail}</small>
            </span>
          ))}
        </span>
      </div>
    </div>
  );
}

/** The note key used before #131, when the setup journal lived only in this browser. */
const legacyKey = (email: string | null, reference: string) => "tradex.flow.note." + email + "." + reference;

/** A note kept only in this browser before #131: shown read-only until removed. */
function LegacyNote({ storageKey }: { storageKey: string }) {
  const [note, setNote] = useState(() => {
    try {
      return localStorage.getItem(storageKey) ?? "";
    } catch {
      return "";
    }
  });
  if (!note) return null;
  return (
    <Callout kind="info" title="Your earlier note (only in this browser)">
      <span className="flow-legacy">{note}</span>{" "}
      <Button
        size="sm"
        variant="ghost"
        onClick={() => {
          try {
            localStorage.removeItem(storageKey);
          } catch {}
          setNote("");
        }}
      >
        Remove
      </Button>
    </Callout>
  );
}

/** A price alert at the zone (server-side: it fires with the tab closed). */
function AlertAtZ({ row, ladder, email, today }: { row: FlowRow; ladder: FlowLadder | null; email: string | null; today: boolean }) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const side = row.side === "bull" ? "long" : "short";
  async function alertAtZ() {
    if (!ladder) return;
    setBusy(true);
    setMessage("");
    // Price still on the far side of Z (positive distance) comes back to it: down for a long, up for a short.
    const away = (row.distToZPct ?? 1) >= 0;
    try {
      await createAlert({
        kind: "price",
        symbol: row.symbol,
        level: ladder.z,
        direction: (row.side === "bull") === away ? "below" : "above",
        label: "Flow entry Z (" + side + ")",
        tag: "entry",
      });
      setMessage("Alert set at " + price(ladder.z) + ": it fires on the server, also with this tab closed.");
    } catch (error) {
      setMessage((error as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <Button icon={<Glyph.bell size={14} />} busy={busy} disabled={!email || !ladder || !today} onClick={() => void alertAtZ()}>
        {"Alert at Z" + (ladder ? " " + price(ladder.z) : "")}
      </Button>
      {message && (
        <span role="status" className="flow-pop-status">
          {message}
        </span>
      )}
    </>
  );
}

const W = 690;
const H = 260;
const PLOT_RIGHT = 610;

/**
 * The 5-minute chart: candles; the active block as a box with its zone band
 * running to the right edge; earlier blocks faint and unlabelled; the zone,
 * the stop and two targets labelled on the right; up to three levels met on
 * the way as amber dotted lines; VWAP dashed.
 */
function SetupChart({ bars, setup, side }: { bars: Bar[]; setup: IntradaySetup; side: "bull" | "bear" }) {
  if (!bars.length) return <EmptyState compact title="No completed candles" />;
  const { ladder, vwap, active } = setup;
  const names = ladderNames(side);
  const passed = passedLevels(setup);
  const labelled = ladder
    ? [
        { name: names.zone, value: ladder.z, kind: "zone" },
        { name: names.stop, value: ladder.s1, kind: "stop" },
        ...ladder.targets.slice(0, 2).map((t, i) => ({ name: names.targets[i], value: t.price, kind: "target" })),
      ]
    : [];
  const values = [...bars.flatMap((b) => [b.high, b.low]), ...labelled.map((l) => l.value), ...passed.map((l) => l.price), ...(vwap ? [vwap.value] : [])];
  const max = Math.max(...values);
  const min = Math.min(...values);
  const pad = (max - min) * 0.06 || max * 0.002;
  const y = (v: number) => 12 + ((max + pad - v) / (max - min + 2 * pad || 1)) * (H - 36);
  const start = bars[0].time;
  const end = bars[bars.length - 1].time + 300000;
  const x = (t: number) => 12 + ((t - start) / (end - start)) * (PLOT_RIGHT - 24);
  const w = Math.min(9, (x(start + 300000) - x(start)) * 0.65);
  return (
    <svg className="flow-chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Five-minute candles with the order block, its zone, the labelled levels, levels met on the way and VWAP">
      {setup.blocks
        .filter((b) => b.id !== active?.id)
        .map((b) => (
          <rect key={b.id} x={Math.max(10, x(b.candleTime))} y={y(b.top)} width={Math.max(1, x(b.brokenAt ?? end) - Math.max(10, x(b.candleTime)))} height={Math.max(1, y(b.bottom) - y(b.top))} className="flow-chart-block-old">
            <title>
              Earlier {b.side} block · {b.state} · {price(b.bottom)}–{price(b.top)}
            </title>
          </rect>
        ))}
      {active && (
        <g>
          <title>
            Order block · {active.state} · {price(active.bottom)}–{price(active.top)}
          </title>
          <rect x={x(active.formedAt)} y={y(active.top)} width={Math.max(1, PLOT_RIGHT - x(active.formedAt))} height={Math.max(1, y(active.bottom) - y(active.top))} className={cx("flow-chart-zone", active.side === "bull" ? "is-bull" : "is-bear")} />
          <rect x={Math.max(10, x(active.candleTime) - w)} y={y(active.top)} width={Math.max(2, x(active.formedAt) - Math.max(10, x(active.candleTime) - w))} height={Math.max(1, y(active.bottom) - y(active.top))} className={cx("flow-chart-block", active.side === "bull" ? "is-bull" : "is-bear")} />
        </g>
      )}
      {vwap && (
        <g>
          <title>VWAP · {price(vwap.value)}</title>
          <line x1="12" x2={PLOT_RIGHT} y1={y(vwap.value)} y2={y(vwap.value)} className="flow-chart-vwap" />
          <text x={PLOT_RIGHT + 4} y={y(vwap.value) + 3} className="flow-chart-label is-vwap">
            VWAP
          </text>
        </g>
      )}
      {passed.map((level) => (
        <g key={`${level.label}:${level.price}`}>
          <title>
            {level.label} · {price(level.price)} · met on the way
          </title>
          <line x1="12" x2={PLOT_RIGHT} y1={y(level.price)} y2={y(level.price)} className="flow-chart-passed" />
        </g>
      ))}
      {labelled.map((level) => (
        <g key={level.name}>
          <title>
            {level.name} · {price(level.value)}
          </title>
          <line x1="12" x2={PLOT_RIGHT} y1={y(level.value)} y2={y(level.value)} className={`flow-chart-level is-${level.kind}`} />
          <text x={PLOT_RIGHT + 4} y={y(level.value) + 3} className={`flow-chart-label is-${level.kind}`}>
            {level.name} {price(level.value)}
          </text>
        </g>
      ))}
      {bars.map((b) => (
        <g key={b.time} className={b.close >= b.open ? "flow-chart-up" : "flow-chart-down"}>
          <title>
            {istTime(b.time)} · O {price(b.open)} H {price(b.high)} L {price(b.low)} C {price(b.close)}
          </title>
          <rect x={x(b.time)} y={y(b.high)} width="1" height={Math.max(1, y(b.low) - y(b.high))} />
          <rect x={x(b.time) - w / 2} y={y(Math.max(b.open, b.close))} width={w} height={Math.max(1, Math.abs(y(b.open) - y(b.close)))} />
        </g>
      ))}
      <g className="flow-chart-axis">
        <text x="10" y={H - 6}>
          {istTime(start)}
        </text>
        <text x={PLOT_RIGHT} y={H - 6} textAnchor="end">
          {istTime(end)} IST
        </text>
      </g>
    </svg>
  );
}
