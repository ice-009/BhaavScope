import { NextResponse } from "next/server";
import type { AiBriefResponse } from "@/contracts/api";
import { aiEnabled } from "@/server/ai/client";
import { summarizeBrief } from "@/server/ai/briefSummary";
import { authed } from "@/server/http";
import { todaysBrief } from "@/server/services/brief";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** The brief's AI summary (#166): today's brief, built now, in 2–3 lines; cached for the day. "off" without a key. */
export const GET = authed(
  "AI brief",
  "Unable to summarise the brief right now.",
  async (email) => NextResponse.json<AiBriefResponse>(aiEnabled() ? await summarizeBrief(email, await todaysBrief(email)) : { status: "off" }),
  () => ({ status: "error" }),
);
