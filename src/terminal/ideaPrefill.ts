import { liveHub } from "@/client/marketData";
import type { IdeaPrefill } from "@/client/ideas";
import { engines, getState } from "./store";

/** The active chart's stock and price (live, else its last bar): what a new idea starts from. */
export function chartedIdea(source: IdeaPrefill["source"]): IdeaPrefill {
  const { cells, activeCell } = getState();
  const symbol = cells[activeCell]?.symbol ?? "";
  const price = liveHub.getLatest(symbol)?.ltp ?? engines.get(activeCell)?.getLastBar()?.close ?? null;
  return { symbol, price, source };
}
