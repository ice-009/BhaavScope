import { NextRequest, NextResponse } from "next/server";
import type { HoldingDto } from "@/contracts/api";
import { authed } from "@/server/http";
import { deleteHolding, updateHolding } from "@/server/services/portfolio";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };

/** Correct a holding's quantity, average price or notes (a HoldingUpdateRequest). */
export const PATCH = authed("Holding update", "Unable to update the holding right now.", async (email, request: NextRequest, context: Context) =>
  NextResponse.json<HoldingDto>(await updateHolding(email, (await context.params).id, await request.json().catch(() => null))),
);

/** Remove a holding. */
export const DELETE = authed("Holding delete", "Unable to remove the holding right now.", async (email, _request: NextRequest, context: Context) => {
  await deleteHolding(email, (await context.params).id);
  return NextResponse.json({ ok: true });
});
