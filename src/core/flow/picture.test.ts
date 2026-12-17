import { describe, expect, it } from "vitest";
import { dayShape, dotView, leadLag, moveScale, sectorRows } from "./picture";
import type { FlowDot, SectorFlow } from "./types";

const dot = (symbol: string, sector: string, movePct: number | undefined, strength = 0, extra: Partial<FlowDot> = {}): FlowDot => ({ symbol, sector, strength, relVolume: null, turnoverCr: null, pick: false, movePct, ...extra });
const sector = (name: string, strength: number, count = 3): SectorFlow => ({ sector: name, strength, up: 0, down: 0, count });

describe("dotView", () => {
  it("reads the new fields", () => {
    expect(dotView(dot("A", "Banks", 0.012, 1.4, { side: "bull", event: true, contender: true }))).toEqual({ movePct: 0.012, side: "bull", event: true, contender: true });
  });

  it("falls back on a board stored before them: side from the signed strength, no move", () => {
    const old = { symbol: "A", sector: "Banks", strength: -0.8, relVolume: null, turnoverCr: null, pick: false };
    expect(dotView(old)).toEqual({ movePct: null, side: "bear", event: false, contender: false });
    expect(dotView({ ...old, strength: 0 }).side).toBeNull();
  });
});

describe("dayShape", () => {
  it("is one-sided when a side has twice the other and a tenth of the universe", () => {
    expect(dayShape({ up: 150, down: 50, oneSidedUp: 60, oneSidedDown: 20, total: 200 })).toBe("bull");
    expect(dayShape({ up: 50, down: 150, oneSidedUp: 10, oneSidedDown: 45, total: 200 })).toBe("bear");
    expect(dayShape({ up: 100, down: 100, oneSidedUp: 30, oneSidedDown: 20, total: 200 })).toBe("two-way");
    // Twice as many, but too few to call the day.
    expect(dayShape({ up: 100, down: 100, oneSidedUp: 8, oneSidedDown: 2, total: 200 })).toBe("two-way");
  });
});

describe("leadLag", () => {
  it("names the strongest sector if it's up and the weakest if it's down, among sectors with 2+ stocks", () => {
    expect(leadLag([sector("Metals", 1.2), sector("IT", -0.8), sector("Banks", 0.3), sector("Tiny", 5, 1)])).toEqual({ leading: sector("Metals", 1.2), lagging: sector("IT", -0.8) });
    expect(leadLag([sector("Metals", 1.2), sector("Banks", 0.3)])).toEqual({ leading: sector("Metals", 1.2), lagging: null });
    expect(leadLag([])).toEqual({ leading: null, lagging: null });
  });
});

describe("sectorRows", () => {
  it("gives a cell per stock, strongest first, with the sector's mean move and counts", () => {
    const rows = sectorRows([sector("IT", -0.5), sector("Banks", 0.9)], [dot("SBIN", "Banks", 0.02), dot("HDFC", "Banks", -0.004), dot("AXIS", "Banks", 0.01), dot("INFY", "IT", -0.015)]);
    expect(rows.map((row) => row.sector)).toEqual(["Banks", "IT"]);
    expect(rows[0].cells.map((cell) => [cell.symbol, cell.tone])).toEqual([["SBIN", "pos"], ["AXIS", "pos"], ["HDFC", "neg"]]);
    expect(rows[0].movePct).toBeCloseTo((0.02 - 0.004 + 0.01) / 3);
    expect(rows[0]).toMatchObject({ up: 2, down: 1 });
  });

  it("colours a stored board's cells by its signed strength", () => {
    const [row] = sectorRows([sector("Banks", 0.1)], [{ symbol: "A", sector: "Banks", strength: -1, relVolume: null, turnoverCr: null, pick: false }]);
    expect(row.cells[0]).toEqual({ symbol: "A", movePct: null, tone: "neg" });
    expect(row.movePct).toBeNull();
  });
});

it("scales the picture to the largest move, at least 1%", () => {
  expect(moveScale([dot("A", "x", 0.031), dot("B", "x", -0.045)])).toBe(0.045);
  expect(moveScale([dot("A", "x", 0.002)])).toBe(0.01);
});
