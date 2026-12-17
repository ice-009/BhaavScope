import { NextRequest, NextResponse } from "next/server";
import type { IdeaDto } from "@/contracts/api";
import { authed } from "@/server/http";
import { deleteIdea, updateIdea } from "@/server/services/ideas";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };

/** Edit an idea's thesis or tag, or archive / restore it (an IdeaUpdateRequest). */
export const PATCH = authed("Idea update", "Unable to update the idea right now.", async (email, request: NextRequest, context: Context) =>
  NextResponse.json<IdeaDto>(await updateIdea(email, (await context.params).id, await request.json().catch(() => null))),
);

/** Delete an idea. */
export const DELETE = authed("Idea delete", "Unable to delete the idea right now.", async (email, _request: NextRequest, context: Context) => {
  await deleteIdea(email, (await context.params).id);
  return NextResponse.json({ ok: true });
});
