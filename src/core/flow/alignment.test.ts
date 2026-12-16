import { describe, expect, it } from "vitest";
import { alignment } from "./alignment";
import type { FlowRow } from "./types";

const row = (over: Partial<Pick<FlowRow, "side" | "sector">> & { rank?: number | null; sectorAgrees?: boolean | null; vwapSide?: "above" | "below" | null } = {}) =>
  ({
    side: over.side ?? "bull",
    sector: over.sector ?? "Banks",
    strength: { rank: over.rank === undefined ? 3 : over.rank },
    tags: { sectorAgrees: over.sectorAgrees === undefined ? true : over.sectorAgrees, vwapSide: over.vwapSide === undefined ? "above" : over.vwapSide },
  }) as unknown as FlowRow;
const market = (up: number, down: number) => ({ breadth: { up, down, oneSidedUp: 0, oneSidedDown: 0, total: up + down } });

describe("alignment", () => {
  it("passes all four for a strong bull with its sector, breadth and VWAP behind it", () => {
    const read = alignment(row(), market(120, 60));
    expect(read).toMatchObject({ passed: 4, of: 4 });
    expect(read.checks.map((check) => check.key)).toEqual(["board", "sector", "breadth", "vwap"]);
  });

  it("mirrors for a bear: breadth down and price below VWAP", () => {
    expect(alignment(row({ side: "bear", vwapSide: "below" }), market(60, 120)).passed).toBe(4);
    expect(alignment(row({ side: "bear", vwapSide: "above" }), market(120, 60)).passed).toBe(2);
  });

  it("says unknown, not fail, when an input is missing", () => {
    const read = alignment(row({ rank: null, sectorAgrees: null, vwapSide: null }), market(90, 90));
    expect(read.checks.map((check) => check.state)).toEqual(["unknown", "unknown", "unknown", "unknown"]);
    expect(read.passed).toBe(0);
  });

  it("fails a stock outside the board size", () => {
    expect(alignment(row({ rank: 25 }), market(120, 60)).checks[0]).toMatchObject({ state: "fail", detail: "#25 on the bullish side" });
  });
});
