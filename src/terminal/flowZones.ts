import type { FlowZoneOverlay } from "@/chart/types";
import type { FlowSetupResponse } from "@/contracts/api";
import type { IntradaySetup } from "@/core/flow/types";

// The chart's "Flow zones" overlay: a stock's order blocks from today's Flow
// board, drawn as boxes on its intraday chart. Pure (tested in flowZones.test.ts);
// ChartCell fetches the setup while the switch is on, the engine draws the boxes.

/** At most this many boxes: the active block plus the newest others. */
export const MAX_FLOW_ZONES = 4;

/**
 * Today's live blocks (fresh or tested; broken ones are gone), the active one
 * first, then the newest. Labels say the side and, once price came back to it,
 * "tested".
 */
export function flowZoneOverlays(setup: IntradaySetup): FlowZoneOverlay[] {
  const activeId = setup.active?.id ?? null;
  const live = setup.blocks.filter((block) => block.state !== "broken");
  const ordered = [...live.filter((block) => block.id === activeId), ...live.filter((block) => block.id !== activeId).sort((a, b) => b.formedAt - a.formedAt)];
  return ordered.slice(0, MAX_FLOW_ZONES).map((block) => ({
    id: block.id,
    side: block.side,
    top: Math.max(block.top, block.bottom),
    bottom: Math.min(block.top, block.bottom),
    time: block.candleTime,
    label: `${block.side === "bull" ? "Bull" : "Bear"} OB${block.state === "tested" ? " · tested" : ""}`,
    active: block.id === activeId,
  }));
}

export type FlowZonesView =
  | { status: "off"; reason: string }
  | { status: "loading" }
  | { status: "none"; reason: string }
  | { status: "ready"; zones: FlowZoneOverlay[] };

/** What the menu row and the engine show for one chart. */
export function flowZonesView(input: { intraday: boolean; replaying: boolean; response: FlowSetupResponse | null; error: string | null }): FlowZonesView {
  if (input.replaying) return { status: "off", reason: "Flow zones show on the live chart, not in a replayed day" };
  if (!input.intraday) return { status: "off", reason: "Flow zones are 5-minute order blocks: open an intraday interval" };
  if (input.error) return { status: "none", reason: "Couldn't load the Flow setup" };
  const response = input.response;
  if (!response) return { status: "loading" };
  if (response.status !== "ready") return { status: "none", reason: "Not on today's Flow board" };
  const zones = flowZoneOverlays(response.setup);
  return zones.length ? { status: "ready", zones } : { status: "none", reason: "No live order block today" };
}
