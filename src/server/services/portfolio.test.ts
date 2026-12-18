import { describe, expect, it } from "vitest";
import { parseHolding, parseHoldingUpdate } from "./portfolio";

describe("parseHolding", () => {
  it("accepts a stock, a whole quantity and a price", () => {
    expect(parseHolding({ symbol: " reliance ", quantity: 10, avgBuyPrice: 1234.567, notes: "  long term " })).toEqual({ symbol: "RELIANCE", quantity: 10, avgBuyPrice: 1234.57, notes: "long term" });
    expect(parseHolding({ symbol: "M&M", quantity: 1, avgBuyPrice: 3000 }).notes).toBeNull();
  });

  it("refuses a bad symbol, quantity or price", () => {
    expect(() => parseHolding(null)).toThrow("Send a holding.");
    expect(() => parseHolding({ symbol: "", quantity: 1, avgBuyPrice: 1 })).toThrow("Pick a stock.");
    expect(() => parseHolding({ symbol: "A", quantity: 1.5, avgBuyPrice: 1 })).toThrow("whole number");
    expect(() => parseHolding({ symbol: "A", quantity: 0, avgBuyPrice: 1 })).toThrow("whole number");
    expect(() => parseHolding({ symbol: "A", quantity: 1, avgBuyPrice: -2 })).toThrow("positive price");
    expect(() => parseHolding({ symbol: "A", quantity: 1, avgBuyPrice: "10" })).toThrow("positive price");
  });
});

describe("parseHoldingUpdate", () => {
  it("keeps only the fields sent", () => {
    expect(parseHoldingUpdate({ quantity: 5 })).toEqual({ quantity: 5 });
    expect(parseHoldingUpdate({ notes: "" })).toEqual({ notes: null });
  });

  it("refuses an empty or bad update", () => {
    expect(() => parseHoldingUpdate({})).toThrow("Nothing to change.");
    expect(() => parseHoldingUpdate({ avgBuyPrice: 0 })).toThrow("positive price");
  });
});
