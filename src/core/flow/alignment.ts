import { FLOW_DEFAULTS } from "./types";
import type { FlowBoard, FlowRow } from "./types";

// The four-point alignment read for one setup (Flow UX popup): is the stock
// strong on its side, does its sector lean the same way, does the market's
// breadth, and is the price on the trade's side of VWAP. A reading aid, not a
// filter: it doesn't change the board or the picks. Pure.

export type AlignState = "pass" | "fail" | "unknown";

export interface AlignCheck {
  key: "board" | "sector" | "breadth" | "vwap";
  label: string;
  state: AlignState;
  /** Why, in a few words. */
  detail: string;
}

const yes = (value: boolean | null | undefined): AlignState => (value === null || value === undefined ? "unknown" : value ? "pass" : "fail");

export function alignment(row: Pick<FlowRow, "side" | "strength" | "tags" | "sector">, market: Pick<FlowBoard["market"], "breadth">, boardSize = FLOW_DEFAULTS.boardSize): { checks: AlignCheck[]; passed: number; of: number } {
  const bull = row.side === "bull";
  const rank = row.strength.rank;
  const { up, down } = market.breadth;
  const breadthLeans = up === down ? null : bull ? up > down : down > up;
  const vwap = row.tags.vwapSide;
  const checks: AlignCheck[] = [
    { key: "board", label: "Stock", state: rank === null ? "unknown" : yes(rank <= boardSize), detail: rank === null ? "No rank" : `#${rank} on the ${bull ? "bullish" : "bearish"} side` },
    { key: "sector", label: "Sector", state: yes(row.tags.sectorAgrees), detail: row.tags.sectorAgrees === null ? `${row.sector}: unknown` : `${row.sector} ${row.tags.sectorAgrees ? "leans the same way" : "doesn't lean this way"}` },
    { key: "breadth", label: "Breadth", state: yes(breadthLeans), detail: `${up} up · ${down} down` },
    { key: "vwap", label: "VWAP", state: vwap === null ? "unknown" : yes(bull ? vwap === "above" : vwap === "below"), detail: vwap === null ? "No VWAP yet" : `Price ${vwap} VWAP` },
  ];
  return { checks, passed: checks.filter((check) => check.state === "pass").length, of: checks.length };
}
