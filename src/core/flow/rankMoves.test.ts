import { describe, expect, it } from "vitest";
import { boardRanks, rankMoves } from "./rankMoves";

const rows = (...symbols: string[]) => symbols.map((symbol) => ({ symbol }));
const board = (bull: string[], bear: string[] = []) => ({ asOf: 1, bull: rows(...bull), bear: rows(...bear) }) as never;

describe("rankMoves", () => {
  it("counts places moved on each side since the previous board", () => {
    const before = boardRanks(board(["A", "B", "C"], ["X", "Y"]));
    const moves = rankMoves(before, board(["C", "A", "B", "D"], ["Y", "X"]));
    expect(moves.bull).toEqual({ C: { moved: 2, enteredTop10: false }, A: { moved: -1, enteredTop10: false }, B: { moved: -1, enteredTop10: false }, D: { moved: null, enteredTop10: true } });
    expect(moves.bear.Y.moved).toBe(1);
  });

  it("flags a stock that climbs into the top ten", () => {
    const eleven = Array.from({ length: 11 }, (_, i) => `S${i}`);
    const now = ["S10", ...eleven.slice(0, 10)];
    const moves = rankMoves(boardRanks(board(eleven)), board(now));
    expect(moves.bull.S10).toEqual({ moved: 10, enteredTop10: true });
    expect(moves.bull.S0.enteredTop10).toBe(false);
  });

  it("knows nothing without a previous board, and a side switch is a new entry", () => {
    expect(rankMoves(null, board(["A"])).bull.A).toEqual({ moved: null, enteredTop10: false });
    expect(rankMoves(boardRanks(board([], ["A"])), board(["A"])).bull.A).toEqual({ moved: null, enteredTop10: true });
  });
});
