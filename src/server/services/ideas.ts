import "server-only";
import type { IdeaCreateRequest, IdeaDto, IdeasResponse, IdeaUpdateRequest } from "@/contracts/api";
import { scoreIdea, tagStats, type IdeaBar, type IdeaSide } from "@/core/ideas/score";
import { DAY_MS } from "@/core/market/session";
import { prisma } from "@/server/db/prisma";
import { RequestError } from "@/server/http";
import { hubClient } from "@/server/providers/hub";
import { userIdFor } from "./alerts";

// The idea notebook (Trade › Ideas): ideas you save to track, never trades.
// Scores come from the hub's unadjusted daily bars (src/core/ideas/score.ts).

const SIDES: readonly IdeaSide[] = ["up", "down", "watch"];
const SOURCES = ["chart", "palette", "manual"] as const;
const MAX_THESIS = 500;
const MAX_TAG = 24;
const BENCHMARK = "NIFTY";
/** The hub's live price replaces the client's only within this fraction of it. */
const LIVE_PRICE_BAND = 0.2;

type IdeaRow = Awaited<ReturnType<typeof prisma.idea.findFirstOrThrow>>;

const level = (value: unknown, name: string): number | null => {
  if (value === undefined || value === null || value === "") return null;
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) throw new RequestError(`${name} must be a positive price.`);
  return value;
};
const cleanTag = (value: unknown) => (typeof value === "string" ? value.trim().toLowerCase().replace(/\s+/g, "-").slice(0, MAX_TAG) : "");

/** A create request, checked (400 with a reason otherwise). Pure apart from throwing. */
export function parseIdea(body: unknown): Required<Omit<IdeaCreateRequest, "source">> & { source: (typeof SOURCES)[number] } {
  if (!body || typeof body !== "object") throw new RequestError("Send an idea.");
  const raw = body as Record<string, unknown>;
  const symbol = typeof raw.symbol === "string" ? raw.symbol.trim().toUpperCase() : "";
  if (!/^[A-Z0-9&_.-]{1,40}$/.test(symbol)) throw new RequestError("Pick a symbol.");
  const side = raw.side as IdeaSide;
  if (!SIDES.includes(side)) throw new RequestError("Choose up, down or watch.");
  const thesis = typeof raw.thesis === "string" ? raw.thesis.trim().slice(0, MAX_THESIS) : "";
  if (!thesis) throw new RequestError("Write the idea in a line.");
  const refPrice = level(raw.refPrice, "The price");
  if (refPrice === null) throw new RequestError("The price is missing.");
  const entry = level(raw.entry, "Entry");
  const stop = level(raw.stop, "Stop");
  const target = level(raw.target, "Target");
  const ref = entry ?? refPrice;
  if (side === "up" && ((stop !== null && stop >= ref) || (target !== null && target <= ref))) throw new RequestError("For an up idea the stop goes below the price and the target above it.");
  if (side === "down" && ((stop !== null && stop <= ref) || (target !== null && target >= ref))) throw new RequestError("For a down idea the stop goes above the price and the target below it.");
  const source = SOURCES.includes(raw.source as (typeof SOURCES)[number]) ? (raw.source as (typeof SOURCES)[number]) : "manual";
  return { symbol, side, thesis, tag: cleanTag(raw.tag), refPrice, entry, stop, target, source };
}

function toDto(row: IdeaRow, score: IdeaDto["score"]): IdeaDto {
  return {
    id: row.id,
    symbol: row.symbol,
    side: row.side as IdeaSide,
    thesis: row.thesis,
    tag: row.tag,
    refPrice: row.refPrice,
    entry: row.entry,
    stop: row.stop,
    target: row.target,
    source: row.source,
    archived: row.archivedAt !== null,
    createdAt: row.createdAt.toISOString(),
    score,
  };
}

/** Daily bars from `from` for the symbols and NIFTY (null when the hub can't be read). */
async function dailyBars(symbols: string[], from: number): Promise<Map<string, IdeaBar[]> | null> {
  const hub = hubClient();
  if (!hub || !symbols.length) return null;
  try {
    const batch = await hub.candlesBatch([...symbols, BENCHMARK], "1d", from, undefined, { adjust: "none" });
    return new Map(Object.entries(batch.series).map(([symbol, series]) => [symbol, series.candles.map((c) => ({ t: c.t, o: c.o, h: c.h, l: c.l, c: c.c }))]));
  } catch {
    return null;
  }
}

export async function listIdeas(email: string): Promise<IdeasResponse> {
  const userId = await userIdFor(email);
  const rows = await prisma.idea.findMany({ where: { userId }, orderBy: { createdAt: "desc" } });
  const from = rows.length ? Math.min(...rows.map((row) => row.createdAt.getTime())) - 7 * DAY_MS : Date.now();
  const bars = await dailyBars([...new Set(rows.map((row) => row.symbol))], from);
  const nifty = bars?.get(BENCHMARK) ?? [];
  const ideas = rows
    .map((row) => toDto(row, bars ? scoreIdea({ side: row.side as IdeaSide, refPrice: row.refPrice, createdAt: row.createdAt.getTime(), stop: row.stop, target: row.target }, bars.get(row.symbol) ?? [], nifty) : null))
    .sort((a, b) => Number(a.archived) - Number(b.archived));
  const stats = tagStats(ideas.flatMap((idea) => (idea.score ? [{ tag: idea.tag, score: idea.score }] : [])));
  return { status: "ready", ideas, stats, note: rows.length && !bars ? "Scores need the Market Data Hub's daily bars, which couldn't be read." : null };
}

export async function createIdea(email: string, body: unknown): Promise<IdeaDto> {
  const idea = parseIdea(body);
  const userId = await userIdFor(email);
  // The hub's live price when there is one (the client's otherwise), so the reference is the market's, not a stale chart's.
  let refPrice = idea.refPrice;
  try {
    const quote = (await hubClient()?.quotes([idea.symbol]))?.quotes.find((q) => q.symbol === idea.symbol);
    // Only a live price near the one you saw: anything far off is a stale or mismatched quote.
    if (quote && Number.isFinite(quote.ltp) && quote.ltp > 0 && Math.abs(quote.ltp / idea.refPrice - 1) <= LIVE_PRICE_BAND) refPrice = quote.ltp;
  } catch {
    // keep the client's price
  }
  const row = await prisma.idea.create({ data: { ...idea, refPrice, userId } });
  return toDto(row, null);
}

async function ownIdea(email: string, id: string): Promise<IdeaRow> {
  const userId = await userIdFor(email);
  const row = await prisma.idea.findFirst({ where: { id, userId } });
  if (!row) throw new RequestError("That idea isn't there any more.", 404);
  return row;
}

export async function updateIdea(email: string, id: string, body: unknown): Promise<IdeaDto> {
  const row = await ownIdea(email, id);
  const raw = (body && typeof body === "object" ? body : {}) as IdeaUpdateRequest;
  const data: { thesis?: string; tag?: string; archivedAt?: Date | null } = {};
  if (typeof raw.thesis === "string") {
    const thesis = raw.thesis.trim().slice(0, MAX_THESIS);
    if (!thesis) throw new RequestError("Write the idea in a line.");
    data.thesis = thesis;
  }
  if (raw.tag !== undefined) data.tag = cleanTag(raw.tag);
  if (typeof raw.archived === "boolean") data.archivedAt = raw.archived ? (row.archivedAt ?? new Date()) : null;
  return toDto(await prisma.idea.update({ where: { id: row.id }, data }), null);
}

export async function deleteIdea(email: string, id: string): Promise<void> {
  const row = await ownIdea(email, id);
  await prisma.idea.delete({ where: { id: row.id } });
}
