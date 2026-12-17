import type { ChartEngine } from "@/chart/engine";
import { RANGE_PRESET, rangeStart, type RangeId } from "@/chart/ranges";
import { engines, getState, updateActiveCell } from "./store";

// The range bar's picks (RangeBar.tsx): a range on the active chart's interval is
// shown at once; another interval is switched to first, and the chart shows the
// range once its bars have loaded (ChartCell calls applyPendingRange).

const pending = new Map<number, RangeId>();

function show(engine: ChartEngine | undefined, id: RangeId) {
  if (!engine) return;
  const start = rangeStart(id, engine.getBars().map((bar) => bar.time));
  if (start !== null) engine.showFrom(start);
}

export function pickRange(id: RangeId) {
  const { activeCell, cells } = getState();
  const cell = cells[activeCell];
  if (!cell) return;
  const { interval } = RANGE_PRESET[id];
  if (cell.interval === interval) {
    pending.delete(activeCell);
    show(engines.get(activeCell), id);
    return;
  }
  pending.set(activeCell, id);
  updateActiveCell({ interval });
}

/** A chart's bars have loaded: show the range picked for it, if one is waiting. */
export function applyPendingRange(index: number, engine: ChartEngine) {
  const id = pending.get(index);
  if (!id) return;
  pending.delete(index);
  show(engine, id);
}
