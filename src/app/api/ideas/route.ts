import { NextRequest, NextResponse } from "next/server";
import type { IdeaDto, IdeasResponse } from "@/contracts/api";
import { authed } from "@/server/http";
import { createIdea, listIdeas } from "@/server/services/ideas";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Your ideas with their scorecards and per-tag stats. */
export const GET = authed(
  "Ideas",
  "Unable to load your ideas right now.",
  async (email) => NextResponse.json<IdeasResponse>(await listIdeas(email)),
  () => ({ status: "error", error: "Unable to load your ideas right now." }),
);

/** Save an idea (an IdeaCreateRequest). */
export const POST = authed("Idea create", "Unable to save the idea right now.", async (email, request: NextRequest) =>
  NextResponse.json<IdeaDto>(await createIdea(email, await request.json().catch(() => null))),
);
