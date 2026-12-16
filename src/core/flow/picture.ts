import type { FlowBreadth, FlowDot, FlowSide, SectorFlow } from "./types";

// The market picture (Flow UX, docs/flow-board.md "The board screen"): every
// F&O stock as a dot at its day's move, bullish above the line and bearish
// below, the counts, the day's shape, the leading and lagging sector, and the
// sector cells (one per stock). Pure; the board screen only draws it.

/** A dot's day move, side and flags; boards stored before these fields existed fall back to the signed strength. */
export function dotView(dot: FlowDot): { movePct: number | null; side: FlowSide | null; event: boolean; contender: boolean } {
  const side = dot.side !== undefined ? dot.side : dot.strength > 0 ? "bull" : dot.strength < 0 ? "bear" : null;
  return { movePct: typeof dot.movePct === "number" && Number.isFinite(dot.movePct) ? dot.movePct : null, side, event: dot.event ?? false, contender: dot.contender ?? false };
}

export type DayShape = "bull" | "two-way" | "bear";

/**
 * The day's shape from the one-sided counts: one-sided when one side has at
 * least twice the other and at least a tenth of the universe; else two-way.
 */
export function dayShape(breadth: FlowBreadth): DayShape {
  const up = breadth.oneSidedUp;
  const down = breadth.oneSidedDown;
  const floor = Math.max(1, breadth.total * 0.1);
  if (up >= floor && up >= 2 * down) return "bull";
  if (down >= floor && down >= 2 * up) return "bear";
  return "two-way";
}

export const DAY_SHAPE_LABEL: Record<DayShape, string> = { bull: "One-sided up", "two-way": "Two-way", bear: "One-sided down" };

/**
 * The leading and lagging sector: the highest and lowest mean signed strength
 * among sectors with at least `minCount` stocks. Null when there's none (or the
 * leader isn't up / the laggard isn't down).
 */
export function leadLag(sectors: readonly SectorFlow[], minCount = 2): { leading: SectorFlow | null; lagging: SectorFlow | null } {
  const counted = sectors.filter((sector) => sector.count >= minCount && Number.isFinite(sector.strength));
  if (!counted.length) return { leading: null, lagging: null };
  const sorted = [...counted].sort((a, b) => b.strength - a.strength || a.sector.localeCompare(b.sector));
  const top = sorted[0];
  const bottom = sorted[sorted.length - 1];
  return { leading: top.strength > 0 ? top : null, lagging: bottom.strength < 0 ? bottom : null };
}

export interface SectorCell {
  symbol: string;
  movePct: number | null;
  /** Up, down or flat on the day (by the move, else the signed strength). */
  tone: "pos" | "neg" | "flat";
}

export interface SectorRow {
  sector: string;
  /** Mean day move of its stocks (%-points as a fraction); null when no moves are known. */
  movePct: number | null;
  /** Mean signed strength, as SectorFlow. */
  strength: number;
  cells: SectorCell[];
  up: number;
  down: number;
}

/** Sectors with a cell per stock (strongest first within each), ordered by mean signed strength, strongest first. */
export function sectorRows(sectors: readonly SectorFlow[], dots: readonly FlowDot[]): SectorRow[] {
  const bySector = new Map<string, FlowDot[]>();
  for (const dot of dots) bySector.set(dot.sector, [...(bySector.get(dot.sector) ?? []), dot]);
  return [...sectors]
    .sort((a, b) => b.strength - a.strength || a.sector.localeCompare(b.sector))
    .map((sector) => {
      const members = bySector.get(sector.sector) ?? [];
      const cells = members
        .map((dot): SectorCell => {
          const { movePct } = dotView(dot);
          const value = movePct ?? dot.strength;
          return { symbol: dot.symbol, movePct, tone: value > 0 ? "pos" : value < 0 ? "neg" : "flat" };
        })
        .sort((a, b) => (b.movePct ?? 0) - (a.movePct ?? 0) || a.symbol.localeCompare(b.symbol));
      const moves = cells.flatMap((cell) => (cell.movePct === null ? [] : [cell.movePct]));
      return {
        sector: sector.sector,
        movePct: moves.length ? moves.reduce((sum, value) => sum + value, 0) / moves.length : null,
        strength: sector.strength,
        cells,
        up: cells.filter((cell) => cell.tone === "pos").length,
        down: cells.filter((cell) => cell.tone === "neg").length,
      };
    });
}

/** The picture's horizontal scale: ± the largest |move| (at least 1%), so every dot fits and 0 sits in the middle. */
export function moveScale(dots: readonly FlowDot[]): number {
  let max = 0.01;
  for (const dot of dots) {
    const { movePct } = dotView(dot);
    if (movePct !== null) max = Math.max(max, Math.abs(movePct));
  }
  return max;
}
