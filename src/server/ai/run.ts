import type Anthropic from "@anthropic-ai/sdk";
import { log } from "@/server/log";
import { aiCall, aiErrorMessage, dailyTokenCap, type AiCall } from "./client";
import { capCheck, noteAiCall, noteAiError, totalTokens, usageDay, usageOf, usageStore, type UsageStore } from "./usage";

// One structured Claude request for a feature that isn't a chat (#166: the
// brief's AI summary and the journal review), on the #161 foundation: off
// without a key, the daily cap checked first, usage recorded whatever the
// answer, errors as one sentence, the answer read as JSON and checked. Plus a
// small per-day cache where two requests for the same key share one call.

export interface AiDeps {
  /** The Claude call, or null when AI is off. */
  call: AiCall | null;
  usage: UsageStore;
  cap: number;
  now: () => number;
}

export const defaultAiDeps = (): AiDeps => ({ call: aiCall(), usage: usageStore(), cap: dailyTokenCap(), now: Date.now });

export type Structured<T> = { status: "ok"; value: T } | { status: "capped"; usedToday: number; cap: number } | { status: "error"; error: string };

/** Claude's message as JSON: refusals and cut-off answers are errors, then `validate` (null = the wrong shape). */
export function readJson<T>(message: Pick<Anthropic.Message, "stop_reason" | "content">, validate: (value: unknown) => T | null, what: string): { ok: true; value: T } | { ok: false; error: string } {
  if (message.stop_reason === "refusal") return { ok: false, error: `Claude declined to write ${what}.` };
  if (message.stop_reason === "max_tokens") return { ok: false, error: "Claude's answer was cut off before it finished." };
  const body = message.content.flatMap((block) => (block.type === "text" ? [block.text] : [])).join("");
  let parsed: unknown;
  try {
    parsed = JSON.parse(body);
  } catch {
    return { ok: false, error: "Claude's answer wasn't valid JSON." };
  }
  const value = validate(parsed);
  return value === null ? { ok: false, error: "Claude's answer didn't have the expected fields." } : { ok: true, value };
}

/** Cap check → call → usage → read. Never throws for an AI failure. `deps.call` must be set (the caller answers "off" first). */
export async function callStructured<T>(
  feature: string,
  email: string,
  deps: AiDeps,
  params: Anthropic.MessageStreamParams,
  read: (message: Anthropic.Message) => { ok: true; value: T } | { ok: false; error: string },
  fields: Record<string, unknown> = {},
): Promise<Structured<T>> {
  const call = deps.call;
  if (!call) return { status: "error", error: "AI is off." };
  const now = deps.now();
  const room = await capCheck(deps.usage, email, now, deps.cap);
  if (!room.ok) return { status: "capped", usedToday: room.used, cap: room.cap };
  let message: Anthropic.Message;
  try {
    message = await call(params);
  } catch (error) {
    const text = aiErrorMessage(error);
    noteAiError(deps.now(), text);
    log.warn(`AI ${feature} failed`, { ...fields, error: text });
    return { status: "error", error: text };
  }
  noteAiCall(deps.now());
  // Billed whether or not the answer is usable.
  const used = usageOf(message.usage);
  await deps.usage.record(email, usageDay(now), used).catch((error) => log.warn("AI usage not recorded", { error }));
  log.info(`AI ${feature}`, { ...fields, stop: message.stop_reason, tokens: totalTokens(used), cacheRead: used.cacheRead, cacheWrite: used.cacheWrite });
  const answer = read(message);
  if (!answer.ok) {
    noteAiError(deps.now(), answer.error);
    return { status: "error", error: answer.error };
  }
  return { status: "ok", value: answer.value };
}

/**
 * Answers kept for the IST day they were made, by key; two requests for the
 * same key at once share one promise. Only answers `keep` accepts are stored
 * (errors and the cap are asked again). Bounded: the oldest go first.
 */
export function dayCache<V>(keep: (value: V) => boolean, max = 500) {
  const done = new Map<string, { day: number; value: V }>();
  const pending = new Map<string, Promise<V>>();
  return {
    clear() {
      done.clear();
      pending.clear();
    },
    async get(key: string, day: number, make: () => Promise<V>): Promise<{ value: V; cached: boolean }> {
      const hit = done.get(key);
      if (hit && hit.day === day) return { value: hit.value, cached: true };
      const running = pending.get(key);
      if (running) return { value: await running, cached: false };
      const work = make();
      pending.set(key, work);
      try {
        const value = await work;
        if (keep(value)) {
          if (done.size >= max) done.delete(done.keys().next().value!);
          done.set(key, { day, value });
        }
        return { value, cached: false };
      } finally {
        pending.delete(key);
      }
    },
  };
}
