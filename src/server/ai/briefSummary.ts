import { createHash } from "node:crypto";
import type { AiBriefResponse } from "@/contracts/api";
import type { Brief, BriefAiLines } from "@/core/alerts/brief";
import { log } from "@/server/log";
import { briefFacts, briefParams, briefStrays, validateBriefLines } from "./briefPrompt";
import { callStructured, dayCache, defaultAiDeps, readJson, type AiDeps } from "./run";
import { usageDay } from "./usage";

// The brief's AI summary (#166): 2–3 lines on top of the 08:45 brief, for the
// /brief page (GET /api/ai/brief) and the Telegram / push brief. Off without
// a key; under the daily cap; one answer per user, brief content and IST day,
// so the 08:45 job's answer is the one the page shows later. Whatever goes
// wrong, the brief itself is unchanged: the page hides the section and the
// Telegram text goes out without it.

const cache = dayCache<AiBriefResponse>((answer) => answer.status === "ok");

/** For tests. */
export const clearBriefSummaryCache = () => cache.clear();

/** The cache key: the user, the brief's day and what Claude would see (so a changed brief gets a new summary). */
const keyOf = (email: string, brief: Brief, facts: unknown) => createHash("sha256").update(JSON.stringify([email, brief.day, facts])).digest("hex");

/** Summarise one user's brief. Never throws for an AI failure. */
export async function summarizeBrief(email: string, brief: Brief, deps: AiDeps = defaultAiDeps()): Promise<AiBriefResponse> {
  if (!deps.call) return { status: "off" };
  const facts = briefFacts(brief);
  const asOf = brief.generatedAt;
  const { value, cached } = await cache.get(keyOf(email, brief, facts), usageDay(deps.now()), async (): Promise<AiBriefResponse> => {
    const answer = await callStructured("brief", email, deps, briefParams(facts, asOf), (message) => readJson(message, validateBriefLines, "the brief's summary"), { day: brief.day });
    if (answer.status !== "ok") return answer;
    return { status: "ok", lines: answer.value, asOf, generatedAt: deps.now(), cached: false, unverified: briefStrays(answer.value, facts) };
  });
  return value.status === "ok" ? { ...value, cached } : value;
}

/**
 * For the 08:45 job: the lines, or null when AI is off, capped, failed or
 * slower than `timeoutMs`; never throws, so the brief always goes out.
 */
export async function briefAiLines(email: string, brief: Brief, deps: AiDeps = defaultAiDeps(), timeoutMs = 60_000): Promise<BriefAiLines | null> {
  if (!deps.call) return null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<null>((resolve) => {
    timer = setTimeout(() => resolve(null), timeoutMs);
  });
  try {
    const answer = await Promise.race([summarizeBrief(email, brief, deps), late]);
    if (!answer) log.warn("AI brief: too slow, sent without it", { timeoutMs });
    return answer?.status === "ok" ? { lines: answer.lines, asOf: answer.asOf } : null;
  } catch (error) {
    log.warn("AI brief: sent without it", { error });
    return null;
  } finally {
    clearTimeout(timer);
  }
}
