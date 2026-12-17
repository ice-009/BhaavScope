import { NextRequest, NextResponse } from "next/server";
import type { AiReviewResponse } from "@/contracts/api";
import { reviewJournal } from "@/server/ai/journalReview";
import { authed } from "@/server/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** "Review my journal" (#166): Claude on the closed trades of a range (an AiReviewRequest); needs 8 of them; cached per range for the day. */
export const POST = authed(
  "AI review",
  "Unable to review your journal right now.",
  async (email, request: NextRequest) => NextResponse.json<AiReviewResponse>(await reviewJournal(email, await request.json().catch(() => null))),
  () => ({ status: "error" }),
);
