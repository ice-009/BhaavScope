import { describe, expect, it } from "vitest";
import type { FlowSetupResponse } from "@/contracts/api";
import type { IntradaySetup, OrderBlockZone } from "@/core/flow/types";
import { MAX_FLOW_ZONES, flowZoneOverlays, flowZonesView } from "./flowZones";

const block = (id: string, patch: Partial<OrderBlockZone> = {}): OrderBlockZone => ({
  id,
  side: "bull",
  top: 101,
  bottom: 100,
  candleTime: 1_000,
  formedAt: 2_000,
  broke: { kind: "swing_high", price: 102 } as OrderBlockZone["broke"],
  displacement: "body",
  legVolumeRatio: null,
  state: "fresh",
  testedAt: null,
  brokenAt: null,
  ...patch,
});

const setup = (blocks: OrderBlockZone[], active: OrderBlockZone | null = null) => ({ symbol: "SBIN", blocks, active }) as unknown as IntradaySetup;

describe("flowZoneOverlays", () => {
  it("drops broken blocks, puts the active one first, then the newest, and labels tested ones", () => {
    const a = block("a", { formedAt: 1 });
    const b = block("b", { formedAt: 3, state: "tested", side: "bear", top: 99, bottom: 100 });
    const c = block("c", { formedAt: 2, state: "broken" });
    const d = block("d", { formedAt: 4 });
    const zones = flowZoneOverlays(setup([a, b, c, d], a));
    expect(zones.map((zone) => zone.id)).toEqual(["a", "d", "b"]);
    expect(zones[0]).toMatchObject({ active: true, label: "Bull OB" });
    expect(zones[2]).toMatchObject({ active: false, label: "Bear OB · tested", top: 100, bottom: 99, side: "bear" });
  });

  it("keeps at most a few boxes", () => {
    const many = Array.from({ length: 9 }, (_, i) => block(`b${i}`, { formedAt: i }));
    expect(flowZoneOverlays(setup(many))).toHaveLength(MAX_FLOW_ZONES);
  });
});

describe("flowZonesView", () => {
  const ready: FlowSetupResponse = { status: "ready", symbol: "SBIN", bars: [], setup: setup([block("a")]) };
  it("is off on daily charts and in a replayed day", () => {
    expect(flowZonesView({ intraday: false, replaying: false, response: null, error: null }).status).toBe("off");
    expect(flowZonesView({ intraday: true, replaying: true, response: ready, error: null }).status).toBe("off");
  });
  it("says why there are no zones", () => {
    expect(flowZonesView({ intraday: true, replaying: false, response: null, error: null })).toEqual({ status: "loading" });
    expect(flowZonesView({ intraday: true, replaying: false, response: { status: "unavailable", reason: "x" }, error: null })).toEqual({ status: "none", reason: "Not on today's Flow board" });
    expect(flowZonesView({ intraday: true, replaying: false, response: null, error: "boom" }).status).toBe("none");
    expect(flowZonesView({ intraday: true, replaying: false, response: { ...ready, setup: setup([block("a", { state: "broken" })]) }, error: null })).toEqual({ status: "none", reason: "No live order block today" });
  });
  it("gives the zones when the stock is on the board", () => {
    const view = flowZonesView({ intraday: true, replaying: false, response: ready, error: null });
    expect(view.status === "ready" && view.zones.map((zone) => zone.id)).toEqual(["a"]);
  });
});
