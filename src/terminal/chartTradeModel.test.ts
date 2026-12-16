import { describe, expect, it } from "vitest";
import { changedLevels, chartTradeSize, flowTrade, journalEntry, paperTrade, planIdeaTrade, positionTrade, positionUpdate, rrText, tradeDrawing } from "./chartTradeModel";

const IDEA = {
  symbol: "TCS",
  screenId: "swing-strong-close",
  entry: { kind: "buy-stop" as const, price: 4012.5 },
  stop: 3950,
  target: 4137.5,
  exitRule: "stop-target",
  holdSessions: 10,
  size: { lot: 175, status: "ok", lots: 2 },
};

const POSITION = { id: "t1", symbol: "SBIN", side: "long" as const, instrument: "futures" as const, entryPrice: 812.4, stop: 798, target: 842, lots: 2, lotSize: 750, status: "open" as const, source: "plan" as const };

describe("builders", () => {
  it("a plan idea: long futures, stop and target draggable, logged as 'I took it'", () => {
    const trade = planIdeaTrade(IDEA, "Strong close");
    expect(trade).toMatchObject({ symbol: "TCS", source: "plan", side: "long", instrument: "futures", entry: 4012.5, stop: 3950, target: 4137.5, lot: 175, interval: "1d", editable: ["stop", "target"] });
    expect(trade.label).toBe("Buy above · Strong close");
    expect(planIdeaTrade({ ...IDEA, entry: { kind: "close", price: 4012.5 } }, "Strong close").label).toBe("Strong close");
    expect(trade.original).toEqual({ entry: 4012.5, stop: 3950, target: 4137.5 });
    expect(trade.journal).toEqual({ symbol: "TCS", screenId: "swing-strong-close", exitRule: "stop-target", holdSessions: 10, lotSize: 175, entryKind: "buy-stop", planLots: 2 });
    expect(planIdeaTrade({ ...IDEA, size: { lot: 175, status: "too-big", lots: 0 } }, "x").journal?.planLots).toBe(0);
  });

  it("an open position: the fill is the entry, drops are saved to it; a closed one is read-only", () => {
    const trade = positionTrade(POSITION, "Strong close");
    expect(trade).toMatchObject({ entry: 812.4, tradeId: "t1", editable: ["stop", "target"], lot: 750, interval: "1d", held: 2 });
    expect(trade.journal).toBeUndefined();
    expect(positionTrade({ ...POSITION, status: "closed" }, "x")).toMatchObject({ tradeId: undefined, editable: [] });
    expect(positionTrade({ ...POSITION, source: "flow", instrument: "cash", lotSize: 1 }, "Flow")).toMatchObject({ interval: "5m", lot: 1 });
  });

  it("a paper trade: entered at its fill (or the planned entry), never logged", () => {
    const paper = { id: "p1", symbol: "INFY", plannedEntry: 1500, stop: 1460, target: null, lots: 1, lotSize: 400, entryPrice: null };
    expect(paperTrade(paper, "Pullback")).toMatchObject({ entry: 1500, target: null, source: "paper", held: 1 });
    expect(paperTrade(paper, "Pullback").journal).toBeUndefined();
    expect(paperTrade({ ...paper, entryPrice: 1502 }, "Pullback").entry).toBe(1502);
  });

  it("a Flow setup: Z, S1, T1 and the block on the 5-minute chart; short for a bear setup", () => {
    const trade = flowTrade({
      symbol: "HDFCBANK",
      side: "bear",
      instrument: "cash",
      ladder: { z: 1650, s1: 1662, targets: [{ price: 1630 }, { price: 1620 }] },
      block: { top: 1652, bottom: 1648, candleTime: 1_700_000_000_000 },
      lot: null,
      setupId: "pick-9",
    });
    expect(trade).toMatchObject({ side: "short", entry: 1650, stop: 1662, target: 1630, interval: "5m", lot: 1, zone: { top: 1652, bottom: 1648, time: 1_700_000_000_000 } });
    expect(trade.journal).toMatchObject({ source: "flow", screenId: "flow", setupId: "pick-9", side: "short", instrument: "cash", exitRule: "intraday", lotSize: 1 });
    expect(flowTrade({ symbol: "X", side: "bull", instrument: "futures", ladder: { z: 10, s1: 9, targets: [] }, block: null, lot: 500, setupId: null })).toMatchObject({ target: null, zone: null, journal: null, lot: 500 });
  });
});

describe("chartTradeSize", () => {
  const base = { capital: 500_000, riskPct: 1, leverage: 4 };

  it("sizes futures in whole lots within the risk", () => {
    // ₹5,000 risk ÷ (₹62.5 × 175) = 0.46 lots → none.
    expect(chartTradeSize({ ...base, instrument: "futures", entry: 4012.5, stop: 3950, lot: 175 })).toMatchObject({ quantity: 0, text: "None", warn: true });
    // ₹5,000 ÷ (₹2 × 750) = 3.3 → 3 lots, losing ₹4,500.
    expect(chartTradeSize({ ...base, instrument: "futures", entry: 812, stop: 810, lot: 750 })).toMatchObject({ quantity: 3, text: "3 lots", risk: 4500, warn: false });
  });

  it("caps futures at capital × leverage, and says which limit bit", () => {
    // Tiny risk: the risk allows 10 lots, ₹20L ÷ (₹1,000 × 750) allows 2.
    expect(chartTradeSize({ ...base, instrument: "futures", entry: 1000, stop: 999.5, lot: 750 })).toMatchObject({ quantity: 2 });
    expect(chartTradeSize({ ...base, instrument: "futures", entry: 30000, stop: 29999, lot: 100 }).title).toMatch(/exposure/);
    expect(chartTradeSize({ ...base, instrument: "futures", entry: 4012.5, stop: 3950, lot: 175 }).title).toMatch(/1 lot risks ₹10,938/);
  });

  it("sizes cash in shares within the risk and the capital", () => {
    // The risk allows ₹5,000 ÷ ₹12 = 416 shares; ₹5L of capital buys 303.
    expect(chartTradeSize({ ...base, instrument: "cash", entry: 1650, stop: 1662, lot: 1 })).toMatchObject({ quantity: 303, text: "303 sh", risk: 3636 });
    expect(chartTradeSize({ ...base, instrument: "cash", entry: 200, stop: 190, lot: 1 })).toMatchObject({ quantity: 500, risk: 5000 });
    expect(chartTradeSize({ ...base, instrument: "cash", entry: 100, stop: 99.99, lot: 1 }).quantity).toBe(5000);
    expect(chartTradeSize({ ...base, capital: 1000, instrument: "cash", entry: 500, stop: 400, lot: 1 })).toMatchObject({ quantity: 0, text: "None" });
  });

  it("shows what a held size loses at the stop where it is now", () => {
    expect(chartTradeSize({ ...base, instrument: "futures", entry: 812.4, stop: 798, lot: 750, held: 2 })).toMatchObject({ quantity: 2, text: "2 lots", risk: 21600, warn: false });
    expect(chartTradeSize({ ...base, instrument: "cash", entry: 1650, stop: 1662, lot: 1, held: 40 })).toMatchObject({ quantity: 40, text: "40 sh", risk: 480 });
    expect(chartTradeSize({ ...base, instrument: "futures", entry: 812.4, stop: 798, lot: null, held: 1 })).toMatchObject({ quantity: 1, risk: null });
  });

  it("can't size without a risk or a lot size", () => {
    expect(chartTradeSize({ ...base, instrument: "futures", entry: 100, stop: 100, lot: 10 })).toMatchObject({ quantity: null, text: "—" });
    expect(chartTradeSize({ ...base, instrument: "futures", entry: 100, stop: 90, lot: null })).toMatchObject({ quantity: null, title: "Lot size unknown" });
  });
});

describe("bar helpers", () => {
  const moved = { ...planIdeaTrade(IDEA, "Strong close"), stop: 3970 };

  it("reads the R:R and what moved", () => {
    expect(rrText({ entry: 100, stop: 90, target: 121 })).toBe("2.1R");
    expect(rrText({ entry: 100, stop: 90, target: null })).toBe("—");
    expect(changedLevels(moved)).toEqual(["stop"]);
    expect(changedLevels(planIdeaTrade(IDEA, "x"))).toEqual([]);
  });

  it("saves only what changed on a position", () => {
    const trade = positionTrade(POSITION, "x");
    expect(positionUpdate(trade)).toBeNull();
    expect(positionUpdate({ ...trade, stop: 805 })).toEqual({ stop: 805 });
    expect(positionUpdate({ ...trade, target: 850 })).toEqual({ target: 850 });
  });

  it("logs the plan's levels, then the moved stop as an edit (so the coach sees it)", () => {
    const entry = journalEntry(moved, 4015, 2, 1_700_000_000_000)!;
    expect(entry.create).toMatchObject({ symbol: "TCS", plannedEntry: 4012.5, stop: 3950, target: 4137.5, entryPrice: 4015, lots: 2, entryAt: 1_700_000_000_000, entryKind: "buy-stop" });
    expect(entry.then).toEqual({ stop: 3970 });
    expect(journalEntry(planIdeaTrade(IDEA, "x"), 4015, 2, 0)!.then).toBeNull();
  });

  it("won't log without a template, a fill or a size", () => {
    expect(journalEntry(positionTrade(POSITION, "x"), 800, 1, 0)).toBeNull();
    expect(journalEntry(moved, 0, 1, 0)).toBeNull();
    expect(journalEntry(moved, 4015, 0, 0)).toBeNull();
  });

  it("turns the trade into a Long/Short Position drawing", () => {
    const drawing = tradeDrawing({ side: "short", entry: 100, stop: 105, target: null }, 1000, 60_000, "d-1", 5);
    expect(drawing).toEqual({
      id: "d-1",
      type: "short",
      color: "#2962ff",
      points: [
        { t: 1000, p: 100 },
        { t: 301_000, p: 90 },
        { t: 301_000, p: 105 },
      ],
    });
  });
});
