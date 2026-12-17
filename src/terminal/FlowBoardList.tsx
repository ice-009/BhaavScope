"use client";

import type { KeyboardEvent } from "react";
import type { RankMove } from "@/core/flow/rankMoves";
import type { FlowMode, FlowRow, FlowSide } from "@/core/flow/types";
import { Button, EmptyState, Section, Sparkline, cx } from "./kit";
import { SIDE_LABEL, pct, statusCell, times } from "./flowModel";

// One side's board (Flow UX): up to 20 compact rows, strongest first. Each row
// is one button: the place ("01"), the stock and its sector, its day path, the
// day's move, its strength as a bar on the board's shared scale, the places
// moved since the board before (a minute earlier), and a ring for a top setup
// or an amber dot for event risk. A row that just entered the top ten glows
// briefly. ↑/↓ move between rows; Enter opens the setup.

const EVENT_CODES = new Set(["event", "news_gap"]);

export function FlowBoardList({
  side,
  rows,
  ordered,
  mode,
  moves,
  scale,
  stamp,
  filtered,
  onSelect,
  onClear,
}: {
  side: FlowSide;
  /** The rows shown (after the filters). */
  rows: readonly FlowRow[];
  /** The side's full board, for each row's place. */
  ordered: readonly FlowRow[];
  mode: FlowMode;
  moves: Record<string, RankMove>;
  /** The strongest strength on either board: one scale for both. */
  scale: number;
  /** The board's minute: a new one replays the top-ten glow. */
  stamp: number;
  filtered: boolean;
  onSelect: (row: FlowRow) => void;
  onClear: () => void;
}) {
  const label = `${SIDE_LABEL[side]} board`;
  const onKey = (event: KeyboardEvent<HTMLOListElement>) => {
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    const buttons = [...event.currentTarget.querySelectorAll<HTMLButtonElement>("button.flow-row")];
    const at = buttons.indexOf(document.activeElement as HTMLButtonElement);
    if (at < 0) return;
    event.preventDefault();
    buttons[Math.max(0, Math.min(buttons.length - 1, at + (event.key === "ArrowDown" ? 1 : -1)))]?.focus();
  };
  return (
    <Section title={SIDE_LABEL[side]} tone={side === "bull" ? "pos" : "neg"} meta={filtered ? `${rows.length} of ${ordered.length}` : String(ordered.length)} className="flow-side">
      {rows.length ? (
        <ol className="flow-list" aria-label={label} onKeyDown={onKey}>
          {rows.map((row) => {
            const place = ordered.indexOf(row) + 1;
            const move = moves[row.symbol];
            const status = statusCell(row, mode);
            const pick = row.status.kind === "pick";
            const event = row.status.kind === "watch" && row.status.reasons.some((reason) => EVENT_CODES.has(reason.code));
            const strength = row.strength.strength;
            const width = Math.max(4, Math.min(100, (strength / scale) * 100));
            const day = row.strength.movePct;
            return (
              <li key={row.symbol}>
                <button
                  type="button"
                  className={cx("flow-row", pick && "is-pick", event && "is-event", move?.enteredTop10 && "is-entered")}
                  // A new minute restarts the glow for the rows that just entered.
                  data-stamp={move?.enteredTop10 ? stamp : undefined}
                  onClick={() => onSelect(row)}
                  title={`${row.symbol} · ${status.label}${status.title ? ` · ${status.title}` : ""}`}
                  aria-label={`${place}. ${row.symbol}, ${pct(day, 2, true)}, strength ${times(strength)}${move?.moved ? `, ${move.moved > 0 ? "up" : "down"} ${Math.abs(move.moved)}` : ""}${pick ? `, ${status.label}` : ""}${event ? ", event risk" : ""}`}
                >
                  <span className="flow-row-place">{String(place).padStart(2, "0")}</span>
                  <span className="flow-row-name">
                    <b>{row.symbol}</b>
                    <small>{row.sector}</small>
                  </span>
                  <Sparkline values={row.spark} label="Day path" tone={side === "bull" ? "pos" : "neg"} className="flow-row-path" />
                  <span className={cx("flow-row-move", "tx-tone", day > 0 ? "tone-pos" : day < 0 ? "tone-neg" : "tone-neutral")}>{pct(day, 2, true)}</span>
                  <span className="flow-row-bar" aria-hidden="true">
                    <span className={`tone-${side === "bull" ? "pos" : "neg"}`} style={{ width: `${width}%` }} />
                  </span>
                  <Delta move={move} />
                  <span className="flow-row-flag" aria-hidden="true">
                    {pick ? <span className="flow-pick-ring" /> : event ? <span className="flow-event-dot" /> : null}
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
      ) : (
        <EmptyState
          compact
          title={ordered.length ? `No matching ${SIDE_LABEL[side].toLowerCase()} stocks` : `No ${SIDE_LABEL[side].toLowerCase()} stocks yet`}
          action={
            ordered.length && filtered ? (
              <Button size="sm" variant="ghost" onClick={onClear}>
                Clear filters
              </Button>
            ) : undefined
          }
        />
      )}
    </Section>
  );
}

/** Places moved since the board before: ▲2, ▼1, "new" (on the board for the first time), or nothing. */
function Delta({ move }: { move: RankMove | undefined }) {
  if (!move) return <span className="flow-row-delta" />;
  if (move.moved === null) return <span className={cx("flow-row-delta", move.enteredTop10 && "is-new")}>{move.enteredTop10 ? "new" : ""}</span>;
  if (move.moved === 0) return <span className="flow-row-delta is-flat">–</span>;
  return <span className={cx("flow-row-delta", move.moved > 0 ? "tone-pos" : "tone-neg")}>{move.moved > 0 ? `▲${move.moved}` : `▼${-move.moved}`}</span>;
}
