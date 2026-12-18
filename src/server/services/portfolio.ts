import "server-only";
import type { HoldingCreateRequest, HoldingDto, HoldingsResponse, HoldingUpdateRequest } from "@/contracts/api";
import { addLot } from "@/core/portfolio/holdings";
import { prisma } from "@/server/db/prisma";
import { RequestError } from "@/server/http";
import { getSymbolInfo } from "@/server/providers/symbols";
import { getUniverse } from "@/server/providers/universe";
import { userIdFor } from "./alerts";

// Portfolio › Holdings (#191): the stocks you own, kept on the PortfolioPosition
// table. Tracking only: nothing here places an order. Prices are not stored;
// the page values holdings from the live feed (src/core/portfolio/holdings.ts).

const MAX_NOTES = 300;
const MAX_QUANTITY = 10_000_000;
const MAX_HOLDINGS = 200;

type PositionRow = Awaited<ReturnType<typeof prisma.portfolioPosition.findFirstOrThrow>>;

const quantityOf = (value: unknown): number => {
  if (typeof value !== "number" || !Number.isInteger(value) || value <= 0 || value > MAX_QUANTITY) throw new RequestError("The quantity must be a whole number of shares.");
  return value;
};
const priceOf = (value: unknown): number => {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0 || value > 10_000_000) throw new RequestError("The average price must be a positive price.");
  return Math.round(value * 100) / 100;
};
const notesOf = (value: unknown): string | null => (typeof value === "string" && value.trim() ? value.trim().slice(0, MAX_NOTES) : null);

/** A create request, checked (400 with a reason otherwise). Pure apart from throwing. */
export function parseHolding(body: unknown): Required<HoldingCreateRequest> {
  if (!body || typeof body !== "object") throw new RequestError("Send a holding.");
  const raw = body as Record<string, unknown>;
  const symbol = typeof raw.symbol === "string" ? raw.symbol.trim().toUpperCase() : "";
  if (!/^[A-Z0-9&_.-]{1,40}$/.test(symbol)) throw new RequestError("Pick a stock.");
  return { symbol, quantity: quantityOf(raw.quantity), avgBuyPrice: priceOf(raw.avgBuyPrice), notes: notesOf(raw.notes) };
}

/** An update request, checked: only the fields sent change. */
export function parseHoldingUpdate(body: unknown): HoldingUpdateRequest {
  const raw = (body && typeof body === "object" ? body : {}) as Record<string, unknown>;
  const update: HoldingUpdateRequest = {};
  if (raw.quantity !== undefined) update.quantity = quantityOf(raw.quantity);
  if (raw.avgBuyPrice !== undefined) update.avgBuyPrice = priceOf(raw.avgBuyPrice);
  if (raw.notes !== undefined) update.notes = notesOf(raw.notes);
  if (!Object.keys(update).length) throw new RequestError("Nothing to change.");
  return update;
}

function toDto(row: PositionRow): HoldingDto {
  return {
    id: row.id,
    symbol: row.symbol,
    name: row.name,
    sector: row.sector,
    quantity: row.quantity,
    avgBuyPrice: row.avgBuyPrice,
    notes: row.notes,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function listHoldings(email: string): Promise<HoldingsResponse> {
  const userId = await userIdFor(email);
  const rows = await prisma.portfolioPosition.findMany({ where: { userId } });
  return { status: "ready", holdings: rows.map(toDto).sort((a, b) => b.quantity * b.avgBuyPrice - a.quantity * a.avgBuyPrice || a.symbol.localeCompare(b.symbol)) };
}

/** The stock's name (which also proves it is a known stock) and its industry from the Nifty 500 list. */
async function describe(symbol: string): Promise<{ name: string; sector: string }> {
  const info = await getSymbolInfo(symbol).catch(() => null);
  if (!info || info.type !== "stock") throw new RequestError(`${symbol} isn't a stock Tradex knows.`);
  const member = (await getUniverse("nifty500").catch(() => [])).find((row) => row.symbol === symbol);
  return { name: info.name || member?.name || symbol, sector: member?.industry ?? "" };
}

export async function createHolding(email: string, body: unknown): Promise<HoldingDto> {
  const input = parseHolding(body);
  const userId = await userIdFor(email);
  const existing = await prisma.portfolioPosition.findFirst({ where: { userId, symbol: input.symbol } });
  if (existing) {
    // Buying more of a stock you hold: one position at the weighted average price.
    const merged = addLot(existing, input.quantity, input.avgBuyPrice);
    if (merged.quantity > MAX_QUANTITY) throw new RequestError("The quantity must be a whole number of shares.");
    const notes = input.notes ?? existing.notes;
    return toDto(await prisma.portfolioPosition.update({ where: { id: existing.id }, data: { quantity: merged.quantity, avgBuyPrice: Math.round(merged.avgBuyPrice * 100) / 100, notes } }));
  }
  if ((await prisma.portfolioPosition.count({ where: { userId } })) >= MAX_HOLDINGS) throw new RequestError(`At most ${MAX_HOLDINGS} holdings.`);
  const { name, sector } = await describe(input.symbol);
  return toDto(await prisma.portfolioPosition.create({ data: { ...input, name, sector, userId } }));
}

async function ownHolding(email: string, id: string): Promise<PositionRow> {
  const userId = await userIdFor(email);
  const row = await prisma.portfolioPosition.findFirst({ where: { id, userId } });
  if (!row) throw new RequestError("That holding isn't there any more.", 404);
  return row;
}

export async function updateHolding(email: string, id: string, body: unknown): Promise<HoldingDto> {
  const update = parseHoldingUpdate(body);
  const row = await ownHolding(email, id);
  return toDto(await prisma.portfolioPosition.update({ where: { id: row.id }, data: update }));
}

export async function deleteHolding(email: string, id: string): Promise<void> {
  const row = await ownHolding(email, id);
  await prisma.portfolioPosition.delete({ where: { id: row.id } });
}
