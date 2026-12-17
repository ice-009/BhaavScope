"use client";

import { sectorRows } from "@/core/flow/picture";
import type { FlowBoard, FlowRow } from "@/core/flow/types";
import { EmptyState, Section, cx } from "./kit";
import { pct } from "./flowModel";

// Sector flow (Flow UX): every sector by its stocks' mean strength, strongest
// first, with its mean day move and a small cell per stock, green up and red
// down, so a sector move (most cells one colour) reads apart from one stock
// carrying it. A cell for a stock on a board opens its setup.

export function FlowSectors({ board, onSelect }: { board: FlowBoard; onSelect: (row: FlowRow) => void }) {
  const rows = sectorRows(board.sectors, board.dots);
  const onBoard = new Map([...board.bull, ...board.bear].map((row) => [row.symbol, row]));
  return (
    <Section title="Sectors" info="Each sector's F&O stocks, strongest sector first: its mean move today, and a cell per stock (green up, red down). Most cells one colour is a sector move; one bright cell is one stock." className="flow-side">
      {rows.length ? (
        <ul className="flow-sec" aria-label="Sector flow">
          {rows.map((row) => (
            <li key={row.sector} title={`${row.sector}: ${row.up} up · ${row.down} down`}>
              <span className="flow-sec-name">{row.sector}</span>
              <span className={cx("flow-sec-move", "tx-tone", (row.movePct ?? 0) > 0 ? "tone-pos" : (row.movePct ?? 0) < 0 ? "tone-neg" : "tone-neutral")}>{pct(row.movePct, 1, true)}</span>
              <span className="flow-sec-cells">
                {row.cells.map((cell) => {
                  const target = onBoard.get(cell.symbol);
                  const title = `${cell.symbol} ${pct(cell.movePct, 2, true)}`;
                  return target ? (
                    <button key={cell.symbol} type="button" className={cx("flow-cell", `tone-${cell.tone}`, "is-link")} title={title} aria-label={`${title}: open setup`} onClick={() => onSelect(target)} />
                  ) : (
                    <span key={cell.symbol} className={cx("flow-cell", `tone-${cell.tone}`)} title={title} />
                  );
                })}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState compact title="No sector flow yet" />
      )}
    </Section>
  );
}
