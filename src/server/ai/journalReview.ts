import { createHash } from "node:crypto";
import type { AiReviewRange, AiReviewResponse, TradeDto } from "@/contracts/api";
import { MIN_SAMPLE, type CoachReport } from "@/core/plan/coach";
import { closedInRange, parseReviewRequest, reviewFacts, reviewParams, reviewStrays, validateReview } from "./reviewPrompt";
import { callStructured, dayCache, defaultAiDeps, readJson, type AiDeps } from "./run";
import { usageDay } from "./usage";

// "Review my journal" (#166): POST /api/ai/review { range }. Off without a
// key; with fewer than MIN_SAMPLE (8) closed trades in the range it says so
// and calls nobody; under the daily cap; one answer per user, range, journal
// content and IST day (closing another trade makes a new one). Two clicks at
// once share one request.

/** What the review reads: the journal (as GET /api/plan/trades answers it) and the coach's report (null when it couldn't be made). */
export interface JournalSource {
  trades(email: string, now: number): Promise<TradeDto[]>;
  coach(email: string, now: number): Promise<CoachReport | null>;
}

/** The real journal and coach, loaded lazily so tests never open the database. */
export const journalSource = (): JournalSource => ({
  async trades(email, now) {
    return (await (await import("@/server/services/trades")).listTrades(email, now)).trades;
  },
  async coach(email, now) {
    const answer = await (await import("@/server/services/coach")).coachFor(email, null, now);
    return answer.status === "ready" ? answer.report : null;
  },
});

const cache = dayCache<AiReviewResponse>((answer) => answer.status === "ok");

/** For tests. */
export const clearReviewCache = () => cache.clear();

/** Review a signed-in user's journal over a range. Throws RequestError (400) for a bad body. */
export async function reviewJournal(email: string, body: unknown, deps: AiDeps = defaultAiDeps(), source: JournalSource = journalSource()): Promise<AiReviewResponse> {
  if (!deps.call) return { status: "off" };
  const range: AiReviewRange = parseReviewRequest(body);
  const now = deps.now();
  const closed = closedInRange(await source.trades(email, now), range, now);
  if (closed.length < MIN_SAMPLE) return { status: "few", range, trades: closed.length, needed: MIN_SAMPLE };

  const report = await source.coach(email, now).catch(() => null);
  const facts = reviewFacts(range, now, closed, report);
  const key = createHash("sha256").update(JSON.stringify([email, range, facts])).digest("hex");
  const refs = facts.trades.map((trade) => trade.ref);
  const { value, cached } = await cache.get(key, usageDay(now), async (): Promise<AiReviewResponse> => {
    const answer = await callStructured("review", email, deps, reviewParams(facts, now), (message) => readJson(message, (json) => validateReview(json, refs), "a review of your journal"), { range, trades: closed.length });
    if (answer.status !== "ok") return answer;
    return { status: "ok", review: answer.value, range, trades: closed.length, asOf: now, generatedAt: deps.now(), cached: false, unverified: reviewStrays(answer.value, facts) };
  });
  return value.status === "ok" ? { ...value, cached } : value;
}
