"use client";

import type { FlowBoard, FlowRow, FlowSide } from "@/core/flow/types";
import { InfoTip, Pill, cx } from "./kit";
import { SIDE_LABEL, ladderNames, pct, price } from "./flowModel";

// Today's top setups (Flow UX): the board's current top three per side, as
// small cards (the rule's place, the stock, its move, the zone and the stop,
// the R:R to the second level). The research gate hasn't passed, so they carry
// "Unproven": a watch list, not calls. A card opens the setup.

export function FlowTopSetups({ board, onSelect }: { board: FlowBoard; onSelect: (row: FlowRow) => void }) {
  const picks = (side: FlowSide) => board[side].filter((row) => row.status.kind === "pick").slice(0, 3);
  const all = [...picks("bull"), ...picks("bear")];
  return (
    <section className="flow-top" aria-label="Top setups">
      <header className="flow-top-head">
        <h3>Top setups</h3>
        {board.mode === "watch" && (
          <span className="flow-mode">
            <Pill tone="warn">Unproven</Pill>
            <InfoTip label="Why the top setups are unproven">
              The same rules as picks (top three per side, at most two per sector, no event risk, a fresh zone, R:R ≥ 1.5), logged so the forward record builds. The research gate hasn&apos;t passed for engine v{board.engineVersion}: a watch list, not buy or sell calls. See Evidence.
            </InfoTip>
          </span>
        )}
      </header>
      {all.length ? (
        <ul className="flow-top-list">
          {all.map((row) => (
            <li key={`${row.side}:${row.symbol}`}>
              <TopCard row={row} onSelect={onSelect} />
            </li>
          ))}
        </ul>
      ) : (
        <p className="flow-dim flow-none">None right now: the rules haven&apos;t found a setup that passes every check.</p>
      )}
    </section>
  );
}

function TopCard({ row, onSelect }: { row: FlowRow; onSelect: (row: FlowRow) => void }) {
  const rank = row.status.kind === "pick" ? row.status.rank : null;
  const ladder = row.setup?.ladder ?? null;
  const names = ladderNames(row.side);
  const rr = ladder ? (ladder.rr2 ?? ladder.rr1) : null;
  const day = row.strength.movePct;
  return (
    <button type="button" className={cx("flow-top-card", `is-${row.side}`)} onClick={() => onSelect(row)} aria-label={`Pick, ${SIDE_LABEL[row.side].toLowerCase()} number ${rank}: ${row.symbol}. Open setup`}>
      <span className="flow-top-rule">
        PICK · {SIDE_LABEL[row.side].toUpperCase()} #{rank}
      </span>
      <span className="flow-top-name">
        <b>{row.symbol}</b>
        <span className={cx("tx-tone", day > 0 ? "tone-pos" : day < 0 ? "tone-neg" : "tone-neutral")}>{pct(day, 2, true)}</span>
      </span>
      {ladder ? (
        <span className="flow-top-levels">
          <span>
            {names.zone} <b>{price(ladder.z)}</b>
          </span>
          <span>
            {names.stop} <b>{price(ladder.s1)}</b>
          </span>
          {rr !== null && (
            <span title={ladder.rr2 !== null ? `To ${names.targets[1]}, after costs` : `To ${names.targets[0]}, after costs`}>
              R:R <b>1 : {rr.toFixed(1)}</b>
            </span>
          )}
        </span>
      ) : (
        <span className="flow-dim">No zone yet</span>
      )}
    </button>
  );
}
