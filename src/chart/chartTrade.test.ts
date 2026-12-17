import { describe, expect, it } from "vitest";
import { levelAt, moveLevel, nudgeLevel, RR_BOX, rrBoxSpan, sameLevels, signedPct, toTick, tradeStats } from "./chartTrade";
import type { ChartTradeOverlay } from "./types";

const LONG: ChartTradeOverlay = { side: "long", entry: 500, stop: 480, target: 540, label: "Plan", editable: ["entry", "stop", "target"] };
const SHORT: ChartTradeOverlay = { side: "short", entry: 500, stop: 520, target: 460, label: "Flow", editable: ["stop", "target"] };

describe("toTick", () => {
  it("rounds to the price's own NSE tick", () => {
    expect(toTick(123.456)).toBe(123.46); // ₹0.01 below ₹250
    expect(toTick(512.32)).toBe(512.3); // ₹0.05 up to ₹1,000
    expect(toTick(2345.67)).toBe(2345.7); // ₹0.10 up to ₹5,000
    expect(toTick(7012.3)).toBe(7012.5); // ₹0.50 up to ₹10,000
  });
});

describe("moveLevel", () => {
  it("moves a level onto the tick", () => {
    expect(moveLevel(LONG, "stop", 470.12)).toEqual({ entry: 500, stop: 470.1, target: 540 });
    expect(moveLevel(LONG, "target", 561.03)).toEqual({ entry: 500, stop: 480, target: 561.05 });
  });

  it("keeps a long's stop below and target above the entry", () => {
    expect(moveLevel(LONG, "stop", 530).stop).toBe(499.95);
    expect(moveLevel(LONG, "target", 400).target).toBe(500.05);
  });

  it("keeps a short's stop above and target below the entry", () => {
    expect(moveLevel(SHORT, "stop", 450).stop).toBe(500.05);
    expect(moveLevel(SHORT, "target", 600).target).toBe(499.95);
    expect(moveLevel(SHORT, "target", 440).target).toBe(440);
  });

  it("keeps the entry between the stop and the target", () => {
    expect(moveLevel(LONG, "entry", 600).entry).toBe(539.95);
    expect(moveLevel(LONG, "entry", 100).entry).toBe(480.05);
    expect(moveLevel(LONG, "entry", 505.02).entry).toBe(505);
    expect(moveLevel(SHORT, "entry", 600).entry).toBe(519.95);
    expect(moveLevel(SHORT, "entry", 300).entry).toBe(460.05);
  });

  it("leaves a trade without a target alone when the target is moved, and lets its entry run up", () => {
    const open = { ...LONG, target: null };
    expect(moveLevel(open, "target", 600)).toEqual({ entry: 500, stop: 480, target: null });
    expect(moveLevel(open, "entry", 900).entry).toBe(900);
  });

  it("never goes to zero or below, and ignores a non-number", () => {
    expect(moveLevel({ ...LONG, entry: 5, stop: 4, target: 6 }, "stop", -10).stop).toBe(0.01);
    expect(moveLevel(LONG, "stop", Number.NaN)).toEqual({ entry: 500, stop: 480, target: 540 });
  });
});

describe("nudgeLevel", () => {
  it("moves a level by whole ticks of its own price", () => {
    expect(nudgeLevel(LONG, "stop", 1).stop).toBe(480.05);
    expect(nudgeLevel(LONG, "target", -2).target).toBe(539.9);
    expect(nudgeLevel({ ...LONG, entry: 200, stop: 190, target: 220 }, "stop", -1).stop).toBe(189.99);
  });

  it("does nothing to a missing target and stops at the entry", () => {
    expect(nudgeLevel({ ...LONG, target: null }, "target", 1).target).toBeNull();
    expect(nudgeLevel({ ...LONG, stop: 499.95 }, "stop", 1).stop).toBe(499.95);
  });
});

describe("tradeStats", () => {
  it("gives risk, reward, R:R and the % moves", () => {
    expect(tradeStats(LONG)).toEqual({ risk: 20, reward: 40, rr: 2, stopPct: -4, targetPct: 8 });
    expect(tradeStats(SHORT)).toMatchObject({ risk: 20, reward: 40, rr: 2, stopPct: 4, targetPct: -8 });
  });

  it("has no R:R without a target or a risk", () => {
    expect(tradeStats({ ...LONG, target: null })).toMatchObject({ reward: null, rr: null, targetPct: null });
    expect(tradeStats({ ...LONG, stop: 500 }).rr).toBeNull();
  });

  it("compares levels", () => {
    expect(sameLevels(LONG, { entry: 500, stop: 480, target: 540 })).toBe(true);
    expect(sameLevels(LONG, { entry: 500, stop: 480, target: null })).toBe(false);
  });
});

describe("rrBoxSpan", () => {
  it("sits a gap right of the last bar, at most the max width", () => {
    const span = rrBoxSpan(600, 8, 1000)!;
    expect(span.left).toBe(600 + 4 + RR_BOX.gap);
    expect(span.right - span.left).toBe(RR_BOX.max);
  });

  it("is pinned to the right edge when the last bar leaves no room", () => {
    expect(rrBoxSpan(980, 8, 1000)).toEqual({ left: 1000 - RR_BOX.edge - RR_BOX.min, right: 1000 - RR_BOX.edge });
    expect(rrBoxSpan(5000, 8, 1000)).toEqual({ left: 1000 - RR_BOX.edge - RR_BOX.min, right: 1000 - RR_BOX.edge });
  });

  it("shrinks to the room left, and gives up on a tiny plot", () => {
    const span = rrBoxSpan(900, 8, 1000)!;
    expect(span.right).toBe(1000 - RR_BOX.edge);
    expect(span.right - span.left).toBeGreaterThanOrEqual(RR_BOX.min);
    expect(rrBoxSpan(10, 8, 40)).toBeNull();
  });
});

describe("levelAt", () => {
  const toY = (price: number) => 1000 - price; // 1 px per rupee

  it("finds the nearest editable line within the tolerance", () => {
    expect(levelAt(LONG, toY, 1000 - 481)).toBe("stop");
    expect(levelAt(LONG, toY, 1000 - 538)).toBe("target");
    expect(levelAt(LONG, toY, 1000 - 510)).toBeNull();
  });

  it("skips levels that can't be dragged", () => {
    expect(levelAt(SHORT, toY, 1000 - 500)).toBeNull();
    expect(levelAt(SHORT, toY, 1000 - 520)).toBe("stop");
    expect(levelAt({ ...LONG, editable: [] }, toY, 1000 - 480)).toBeNull();
  });
});

it("signs a percent with a real minus", () => {
  expect(signedPct(2.314)).toBe("+2.31%");
  expect(signedPct(-1.05)).toBe("−1.05%");
});
