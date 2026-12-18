import { describe, expect, it } from "vitest";
import { addLot, compareWithModel, sectorWeights, summarizeHoldings, type Holding } from "./holdings";

const holding = (symbol: string, quantity: number, avgBuyPrice: number, sector = "Energy"): Holding => ({ id: symbol, symbol, name: symbol, sector, quantity, avgBuyPrice, notes: null });

describe("summarizeHoldings", () => {
  it("values each holding and the totals at today's prices", () => {
    const prices: Record<string, { price: number; prevClose: number }> = { A: { price: 120, prevClose: 100 }, B: { price: 50, prevClose: 50 } };
    const summary = summarizeHoldings([holding("A", 10, 100), holding("B", 20, 60)], (symbol) => prices[symbol] ?? null);
    expect(summary.invested).toBe(2200);
    expect(summary.value).toBe(2200);
    expect(summary.pnl).toBe(0);
    expect(summary.pnlPct).toBe(0);
    expect(summary.dayChange).toBe(200);
    // Yesterday's value: A 1000 + B 1000.
    expect(summary.dayPct).toBeCloseTo(10);
    const a = summary.rows.find((row) => row.symbol === "A")!;
    expect(a).toMatchObject({ invested: 1000, value: 1200, pnl: 200, pnlPct: 20, dayChange: 200, dayPct: 20 });
    expect(a.weight).toBeCloseTo(1200 / 2200);
    // Largest first.
    expect(summary.rows.map((row) => row.symbol)).toEqual(["A", "B"]);
  });

  it("counts a holding without a price at cost and leaves it out of the P&L", () => {
    const summary = summarizeHoldings([holding("A", 10, 100), holding("B", 5, 200)], (symbol) => (symbol === "A" ? { price: 110, prevClose: null } : null));
    expect(summary.unpriced).toBe(1);
    expect(summary.value).toBe(1100 + 1000);
    expect(summary.pnl).toBe(100);
    expect(summary.pnlPct).toBe(10);
    expect(summary.dayChange).toBe(0);
    expect(summary.dayPct).toBeNull();
    const b = summary.rows.find((row) => row.symbol === "B")!;
    expect(b).toMatchObject({ price: null, value: null, pnl: null, dayChange: null });
    expect(b.weight).toBeCloseTo(1000 / 2100);
  });

  it("is empty without holdings", () => {
    expect(summarizeHoldings([], () => null)).toMatchObject({ rows: [], invested: 0, value: 0, pnl: 0, pnlPct: null, dayPct: null, unpriced: 0 });
  });
});

describe("sectorWeights", () => {
  it("adds weights per sector, blank as Other, largest first", () => {
    expect(sectorWeights([{ sector: "IT", weight: 0.2 }, { sector: "", weight: 0.1 }, { sector: "Banks", weight: 0.3 }, { sector: "IT", weight: 0.4 }])).toEqual([
      { sector: "IT", weight: expect.closeTo(0.6) },
      { sector: "Banks", weight: 0.3 },
      { sector: "Other", weight: 0.1 },
    ]);
  });
});

describe("addLot", () => {
  it("averages the price over both lots", () => {
    expect(addLot({ quantity: 10, avgBuyPrice: 100 }, 30, 140)).toEqual({ quantity: 40, avgBuyPrice: 130 });
  });
});

describe("compareWithModel", () => {
  it("measures the overlap and lists what is missing and extra", () => {
    const result = compareWithModel(
      [{ symbol: "A", weight: 0.5 }, { symbol: "B", weight: 0.3 }, { symbol: "X", weight: 0.2 }],
      [{ symbol: "A", weight: 0.2 }, { symbol: "B", weight: 0.4 }, { symbol: "C", weight: 0.25 }, { symbol: "D", weight: 0.15 }],
    );
    expect(result.overlap).toBeCloseTo(0.2 + 0.3);
    expect(result.shared.map((row) => row.symbol)).toEqual(["B", "A"]);
    expect(result.missing).toEqual([{ symbol: "C", model: 0.25 }, { symbol: "D", model: 0.15 }]);
    expect(result.extra).toEqual([{ symbol: "X", yours: 0.2 }]);
  });

  it("is a full overlap for the same portfolio", () => {
    const same = [{ symbol: "A", weight: 0.6 }, { symbol: "B", weight: 0.4 }];
    expect(compareWithModel(same, same).overlap).toBeCloseTo(1);
  });
});
