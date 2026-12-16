"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { DAY_SHAPE_LABEL, dayShape, dotView, leadLag, moveScale } from "@/core/flow/picture";
import { FLOW_SESSION, type FlowBoard, type FlowDot, type FlowRow } from "@/core/flow/types";
import { istParts } from "@/core/market/session";
import { Pill, SplitBar, Stat, StatRow, cx, type Tone } from "./kit";
import { num, pct, times } from "./flowModel";

// The market picture (Flow UX): every F&O stock as a dot at its move for the
// day on one scale, the one-sided bullish ones stacked above the line and the
// bearish below (the rest on it), with the counts, the day's shape, the
// leading and lagging sector, breadth and the indices underneath. The board's
// contenders are bright, today's top setups ringed, event risks amber. A dot
// on a board opens its setup. Pure geometry is in src/core/flow/picture.ts.

const HEIGHT = 128;
const MID = 64;
const PAD_X = 10;
const R = 3.5;

interface Placed {
  dot: FlowDot;
  x: number;
  y: number;
  side: "bull" | "bear" | null;
  event: boolean;
  contender: boolean;
  movePct: number | null;
}

/** Dots at their move, stacked away from the line in columns one dot wide so none overlap (squeezed if a column runs out of room). */
function place(dots: readonly FlowDot[], width: number): Placed[] {
  const scale = moveScale(dots);
  const half = (width - PAD_X * 2) / 2;
  const step = R * 2 + 1;
  const columns = new Map<string, number>();
  const room = MID - R - 4;
  // Contenders last, so they sit on top.
  const ordered = [...dots].sort((a, b) => Number(dotView(a).contender) - Number(dotView(b).contender) || Math.abs(a.strength) - Math.abs(b.strength));
  return ordered.map((dot) => {
    const view = dotView(dot);
    const move = view.movePct ?? 0;
    const x = PAD_X + half + (Math.max(-scale, Math.min(scale, move)) / scale) * half;
    if (!view.side) return { dot, x, y: MID, ...view };
    const key = `${view.side}:${Math.round(x / step)}`;
    const n = columns.get(key) ?? 0;
    columns.set(key, n + 1);
    const offset = Math.min(room, 6 + n * step);
    return { dot, x, y: view.side === "bull" ? MID - offset : MID + offset, ...view };
  });
}

export function FlowPicture({ board, onSelect }: { board: FlowBoard; onSelect: (row: FlowRow) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(720);
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    const report = () => setWidth(Math.max(280, element.clientWidth));
    report();
    const observer = new ResizeObserver(report);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const rows = new Map([...board.bull, ...board.bear].map((row) => [row.symbol, row]));
  const placed = place(board.dots, width);
  const scale = moveScale(board.dots);
  const { breadth } = board.market;
  const shape = dayShape(breadth);
  const { leading, lagging } = leadLag(board.sectors);
  const opening = istParts(board.asOf).minutes < FLOW_SESSION.openingRangeEnd;
  const index = (name: string, value: FlowBoard["market"]["nifty"]) => {
    const tone: Tone = value?.side === "bull" ? "pos" : value?.side === "bear" ? "neg" : "neutral";
    return (
      <Stat
        size="sm"
        label={name}
        tone={tone}
        title={value?.side ? `${name}: ${value.side === "bull" ? "bullish" : "bearish"} one-sided move, ${times(value.strength)} its usual` : `${name}: no one-sided move`}
        value={value?.side ? `${value.side === "bull" ? "▲" : "▼"} ${times(value.strength)}` : "–"}
      />
    );
  };

  return (
    <section className="flow-picture" aria-label="Market picture">
      <div className="flow-picture-head">
        <span className="flow-count tone-pos" title="One-sided bullish F&O stocks">
          ▲ <b>{breadth.oneSidedUp}</b> bullish
        </span>
        <span className="flow-count tone-neg" title="One-sided bearish F&O stocks">
          ▼ <b>{breadth.oneSidedDown}</b> bearish
        </span>
        <Pill tone={shape === "bull" ? "pos" : shape === "bear" ? "neg" : "neutral"} title="From the one-sided counts: one side with twice the other and a tenth of the stocks">
          {DAY_SHAPE_LABEL[shape]}
        </Pill>
        {leading && (
          <span className="flow-leader" title={`Leading sector: mean strength ${num(leading.strength)}, ${leading.up} up · ${leading.down} down`}>
            Leading <b>{leading.sector}</b>
          </span>
        )}
        {lagging && (
          <span className="flow-leader" title={`Lagging sector: mean strength ${num(lagging.strength)}, ${lagging.up} up · ${lagging.down} down`}>
            Lagging <b>{lagging.sector}</b>
          </span>
        )}
        {opening && (
          <Pill tone="warn" title="The first fifteen minutes are noise: the strength reading and the setups settle once the opening range is in.">
            Opening range · setups from 09:30
          </Pill>
        )}
      </div>
      <div ref={ref} className="flow-picture-plot">
        <svg width={width} height={HEIGHT + 16} role="img" aria-label={`${board.dots.length} F&O stocks by today's move: ${breadth.oneSidedUp} one-sided bullish above the line, ${breadth.oneSidedDown} bearish below`}>
          <line x1={PAD_X} x2={width - PAD_X} y1={MID} y2={MID} className="flow-pic-axis" />
          <line x1={width / 2} x2={width / 2} y1={6} y2={HEIGHT - 6} className="flow-pic-zero" />
          {placed.map(({ dot, x, y, side, event, contender, movePct }) => {
            const row = rows.get(dot.symbol);
            const title = `${dot.symbol} · ${movePct === null ? "move unknown" : pct(movePct, 2, true)} · ${dot.sector}${event ? " · event risk" : ""}${dot.pick ? " · top setup" : ""}`;
            return (
              <g
                key={dot.symbol}
                className={cx("flow-pic-dot", side ? `is-${side}` : "is-flat", contender && "is-contender", event && "is-event", row && "is-link")}
                onClick={row ? () => onSelect(row) : undefined}
                data-symbol={dot.symbol}
              >
                <title>{title}</title>
                {dot.pick && <circle cx={x} cy={y} r={R + 3} className="flow-pic-ring" />}
                <circle cx={x} cy={y} r={contender ? R + 0.5 : R} />
              </g>
            );
          })}
          <g className="flow-pic-text">
            <text x={PAD_X} y={HEIGHT + 12}>
              −{pct(scale, 1)}
            </text>
            <text x={width / 2} y={HEIGHT + 12} textAnchor="middle">
              0%
            </text>
            <text x={width - PAD_X} y={HEIGHT + 12} textAnchor="end">
              +{pct(scale, 1)}
            </text>
          </g>
        </svg>
      </div>
      <StatRow className="flow-picture-foot">
        <Stat
          size="sm"
          label="Breadth"
          value={
            <span className="flow-breadth">
              <SplitBar up={breadth.up} down={breadth.down} label={`Advancing ${breadth.up} · Declining ${breadth.down}`} />
              <span>
                {breadth.up} up · {breadth.down} down
              </span>
            </span>
          }
        />
        {index("NIFTY", board.market.nifty)}
        {index("BANKNIFTY", board.market.bank)}
        <Stat size="sm" label="VIX" value={num(board.market.vix, 1)} />
      </StatRow>
    </section>
  );
}
