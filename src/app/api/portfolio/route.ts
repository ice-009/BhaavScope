import { NextRequest, NextResponse } from "next/server";
import type { HoldingDto, HoldingsResponse } from "@/contracts/api";
import { authed } from "@/server/http";
import { createHolding, listHoldings } from "@/server/services/portfolio";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Your holdings (Portfolio › Holdings). Tracking only. */
export const GET = authed(
  "Holdings",
  "Unable to load your holdings right now.",
  async (email) => NextResponse.json<HoldingsResponse>(await listHoldings(email)),
  () => ({ status: "error", error: "Unable to load your holdings right now." }),
);

/** Add a holding (a HoldingCreateRequest); a stock you already hold is added to its position. */
export const POST = authed("Holding create", "Unable to save the holding right now.", async (email, request: NextRequest) =>
  NextResponse.json<HoldingDto>(await createHolding(email, await request.json().catch(() => null))),
);
