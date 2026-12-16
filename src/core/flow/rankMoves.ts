import type { FlowBoard, FlowSide } from "./types";

// Rank changes between two boards (Flow UX): how many places each stock moved
// on its side since the previous board (a minute earlier live; five minutes on
// a rebuilt day), and which stocks just entered the side's top ten. Pure.

/** A board reduced to each side's symbols in rank order: what the server sends as `previous`. */
export interface FlowRanks {
  asOf: number;
  bull: string[];
  bear: string[];
}

export const boardRanks = (board: Pick<FlowBoard, "asOf" | "bull" | "bear">): FlowRanks => ({
  asOf: board.asOf,
  bull: board.bull.map((row) => row.symbol),
  bear: board.bear.map((row) => row.symbol),
});

export interface RankMove {
  /** Places moved up (+) or down (−) on the side; null when it wasn't on that side's board before. */
  moved: number | null;
  /** Now in the top ten and wasn't before. */
  enteredTop10: boolean;
}

export const TOP_TEN = 10;

/** Per side, per symbol on the board now. With no previous board every move is unknown (null) and nothing "entered". */
export function rankMoves(previous: FlowRanks | null | undefined, board: Pick<FlowBoard, "bull" | "bear">): Record<FlowSide, Record<string, RankMove>> {
  const side = (now: readonly string[], before: readonly string[] | null): Record<string, RankMove> => {
    const was = new Map(before?.map((symbol, index) => [symbol, index]) ?? []);
    const out: Record<string, RankMove> = {};
    now.forEach((symbol, index) => {
      const prior = was.get(symbol);
      out[symbol] = {
        moved: before === null || prior === undefined ? null : prior - index,
        enteredTop10: before !== null && index < TOP_TEN && (prior === undefined || prior >= TOP_TEN),
      };
    });
    return out;
  };
  return {
    bull: side(board.bull.map((row) => row.symbol), previous ? previous.bull : null),
    bear: side(board.bear.map((row) => row.symbol), previous ? previous.bear : null),
  };
}
