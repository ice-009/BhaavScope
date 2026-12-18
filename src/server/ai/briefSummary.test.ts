import { beforeEach, describe, expect, it, vi } from "vitest";
import Anthropic from "@anthropic-ai/sdk";
import { briefPushBody, briefTelegramText, composeBrief, type BriefInput } from "@/core/alerts/brief";
import type { AiCall } from "./client";
import { BRIEF_SCHEMA, BRIEF_SYSTEM_PROMPT, briefFacts, briefParams, briefStrays, validateBriefLines } from "./briefPrompt";
import { briefAiLines, clearBriefSummaryCache, summarizeBrief } from "./briefSummary";
import { RESEARCH_VERDICTS } from "./prompt";
import type { AiDeps } from "./run";
import { memoryUsageStore, usageDay } from "./usage";

// The brief's AI summary (#166) with a mocked Claude: the prompt and schema,
// what Claude sees, the checks on the answer, the day cache, the cap, and the
// fallbacks (off, errors, refusals, slow answers) that leave the brief as it
// was. Never calls the real API.

const DAY = Date.UTC(2026, 11, 7);
const PREV = Date.UTC(2026, 11, 4);
const NOW = DAY - 5.5 * 3_600_000 + (8 * 60 + 45) * 60_000; // 08:45 IST

const input = (over: Partial<BriefInput> = {}): BriefInput => ({
  now: NOW,
  day: DAY,
  tradingDay: true,
  calendarKnown: true,
  previousTradingDay: PREV,
  plan: {
    day: PREV,
    kind: "final",
    sealedAt: PREV + 14 * 3_600_000,
    hash: "ab".repeat(32),
    state: "up",
    ideas: [{ rank: 1, symbol: "SBIN", screenName: "Breakout", entryKind: "buy-stop", entry: 812.5, stop: 790, target: 860, expectedR: 0.35 }],
  },
  trades: [{ symbol: "ITC", entryPrice: 400, stop: 390, target: null, lastClose: 389, action: "Stop 390.00 was hit: exit at the open", urgent: true, r: -1.1 }],
  results: [{ symbol: "SBIN", company: "State Bank", date: DAY, purpose: "Financial Results" }],
  watchlist: [],
  ban: { today: ["IDEA"], previous: ["IDEA", "SAIL"] },
  health: { verdict: "degraded", issues: [{ severity: "warning", text: "Lots are a day old (secret-ish detail 12345)." }] },
  flow: null,
  ...over,
});
const BRIEF = composeBrief(input());
const LINES = ["ITC closed below its 390 stop: the tracker says exit at the open.", "SBIN, the plan's only idea, reports results today; NIFTY is above its 200-day average."];

function reply(text: string, stop: Anthropic.Message["stop_reason"] = "end_turn"): Anthropic.Message {
  return {
    id: "msg_test",
    type: "message",
    role: "assistant",
    model: "claude-opus-5-5",
    content: [{ type: "text", text, citations: null }],
    stop_reason: stop,
    stop_sequence: null,
    stop_details: null,
    container: null,
    usage: { input_tokens: 900, output_tokens: 400, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 },
  } as unknown as Anthropic.Message;
}

type Deps = AiDeps & { call: ReturnType<typeof vi.fn<AiCall>> };
function deps(over: Partial<AiDeps> = {}): Deps {
  const call = vi.fn<AiCall>(async () => reply(JSON.stringify({ lines: LINES })));
  return { call, usage: memoryUsageStore(), cap: 10_000, now: () => NOW, ...over } as Deps;
}

beforeEach(() => clearBriefSummaryCache());

describe("the prompt", () => {
  it("is stable text with the research verdicts and no time in it (the cache breakpoint)", () => {
    for (const verdict of RESEARCH_VERDICTS) expect(BRIEF_SYSTEM_PROMPT).toContain(verdict);
    expect(BRIEF_SYSTEM_PROMPT).toMatch(/Use only numbers that appear in the JSON/);
    expect(BRIEF_SYSTEM_PROMPT).not.toContain(String(new Date().getUTCFullYear() + 1));
    const params = briefParams(briefFacts(BRIEF), BRIEF.generatedAt);
    expect(params).toMatchObject({ model: "claude-opus-5-5", thinking: { type: "adaptive" }, output_config: { effort: "low", format: { type: "json_schema", schema: BRIEF_SCHEMA } } });
    expect(params.system).toEqual([{ type: "text", text: BRIEF_SYSTEM_PROMPT, cache_control: { type: "ephemeral" } }]);
    expect(JSON.stringify(params.messages)).toContain("08:45 IST");
  });

  it("has a strict schema: one list of strings", () => {
    expect(BRIEF_SCHEMA).toMatchObject({ required: ["lines"], additionalProperties: false, properties: { lines: { type: "array", items: { type: "string" } } } });
  });

  it("sees the brief's content (plan, regime, trades, results, ban, Flow) but not its hash or health", () => {
    const facts = briefFacts(composeBrief(input({ flow: { day: PREV, setups: 4, filled: 2, scored: 4, avgR: -0.4, proven: false } })));
    expect(facts.plan).toMatchObject({ regime: "NIFTY above its 200-day average", ideas: [{ symbol: "SBIN", entry: "buy-stop 812.5", stop: 790, target: 860, expectedR: 0.35 }] });
    expect(facts.openTrades).toEqual([expect.objectContaining({ symbol: "ITC", rNow: -1.1, urgent: true, today: "Stop 390.00 was hit: exit at the open" })]);
    expect(facts.resultsToday).toEqual([{ symbol: "SBIN", why: ["in the plan"], purpose: "Financial Results" }]);
    expect(facts.fnoBan).toEqual({ today: ["IDEA"], newToday: [], outToday: ["SAIL"], yoursInIt: [] });
    expect(facts.flowPreviousSession).toMatch(/^Flow \(unproven\)/);
    const text = JSON.stringify(facts);
    expect(text).not.toContain("abab");
    expect(text).not.toContain("Lots are a day old");
  });

  it("says when pieces are unknown or missing", () => {
    const facts = briefFacts(composeBrief(input({ plan: { missing: "No sealed plan yet: x" }, results: null, ban: { today: null, previous: null } })));
    expect(facts.plan).toEqual({ missing: "No sealed plan yet: x" });
    expect(facts.resultsToday).toBe("unknown");
    expect(facts.fnoBan).toBe("unknown");
  });
});

describe("the answer", () => {
  it("keeps 1–3 non-empty lines and rejects anything else", () => {
    expect(validateBriefLines({ lines: [" a ", "", "b", "c", "d"] })).toEqual(["a", "b", "c"]);
    expect(validateBriefLines({ lines: [] })).toBeNull();
    expect(validateBriefLines({ lines: "a" })).toBeNull();
    expect(validateBriefLines(["a"])).toBeNull();
    expect(validateBriefLines({ lines: ["x".repeat(500)] })![0]).toHaveLength(280);
  });

  it("flags numbers that aren't in the brief or the verdicts", () => {
    const facts = briefFacts(BRIEF);
    expect(briefStrays(LINES, facts)).toEqual([]);
    expect(briefStrays(["ITC may fall to 372 today, a 4.4% drop."], facts)).toEqual(["372", "4.4"]);
  });
});

describe("summarizeBrief", () => {
  it("is off without a key and calls nobody", async () => {
    expect(await summarizeBrief("me@example.com", BRIEF, { ...deps(), call: null })).toEqual({ status: "off" });
  });

  it("calls Claude once, records the tokens and returns the lines with the brief's as-of time", async () => {
    const d = deps();
    expect(await summarizeBrief("me@example.com", BRIEF, d)).toEqual({ status: "ok", lines: LINES, asOf: NOW, generatedAt: NOW, cached: false, unverified: [] });
    expect(d.call).toHaveBeenCalledTimes(1);
    expect(await d.usage.usedOn("me@example.com", usageDay(NOW))).toBe(1300);
  });

  it("is cached for the day: the page after the 08:45 job costs nothing; a changed brief or a new day asks again", async () => {
    const d = deps();
    await summarizeBrief("me@example.com", BRIEF, d);
    // The page rebuilds the brief later: same content, new build time.
    expect(await summarizeBrief("me@example.com", { ...BRIEF, generatedAt: NOW + 3_600_000 }, d)).toMatchObject({ status: "ok", cached: true, asOf: NOW });
    expect(d.call).toHaveBeenCalledTimes(1);
    await summarizeBrief("me@example.com", composeBrief(input({ trades: [] })), d);
    expect(d.call).toHaveBeenCalledTimes(2);
    await summarizeBrief("me@example.com", BRIEF, { ...d, now: () => NOW + 86_400_000 });
    expect(d.call).toHaveBeenCalledTimes(3);
  });

  it("shares one call between the job and the page at once", async () => {
    const d = deps();
    const [a, b] = await Promise.all([summarizeBrief("me@example.com", BRIEF, d), summarizeBrief("me@example.com", BRIEF, d)]);
    expect(a.status).toBe("ok");
    expect(b.status).toBe("ok");
    expect(d.call).toHaveBeenCalledTimes(1);
  });

  it("enforces the daily cap before calling", async () => {
    const d = deps({ cap: 1000 });
    await d.usage.record("me@example.com", usageDay(NOW), { input: 1000, cacheWrite: 0, cacheRead: 0, output: 0 });
    expect(await summarizeBrief("me@example.com", BRIEF, d)).toEqual({ status: "capped", usedToday: 1000, cap: 1000 });
    expect(d.call).not.toHaveBeenCalled();
  });

  it("turns errors, refusals and bad JSON into an error (not cached, so the next ask tries again)", async () => {
    const overloaded = Anthropic.APIError.generate(529, { type: "error", error: { type: "overloaded_error", message: "busy" } }, "busy", new Headers());
    const d = deps({ call: vi.fn<AiCall>(async () => Promise.reject(overloaded)) });
    expect(await summarizeBrief("me@example.com", BRIEF, d)).toEqual({ status: "error", error: "Claude is overloaded right now. Try again shortly." });
    expect(await summarizeBrief("me@example.com", BRIEF, deps({ call: vi.fn<AiCall>(async () => reply("", "refusal")) }))).toEqual({ status: "error", error: "Claude declined to write the brief's summary." });
    expect(await summarizeBrief("me@example.com", BRIEF, deps({ call: vi.fn<AiCall>(async () => reply("not json")) }))).toEqual({ status: "error", error: "Claude's answer wasn't valid JSON." });
    const ok = deps();
    expect((await summarizeBrief("me@example.com", BRIEF, ok)).status).toBe("ok");
  });
});

describe("the 08:45 delivery", () => {
  it("adds the labelled lines to Telegram and push when Claude answered", async () => {
    const ai = await briefAiLines("me@example.com", BRIEF, deps());
    expect(ai).toEqual({ lines: LINES, asOf: NOW });
    const text = briefTelegramText(BRIEF, ai);
    expect(text).toContain("*✦ AI summary*");
    expect(text).toContain("_AI · from BhaavScope data as of 08:45 IST · Not advice_");
    expect(text.indexOf("AI summary")).toBeLessThan(text.indexOf("*Plan*"));
    expect(briefPushBody(BRIEF, ai)).toContain(`✦ AI (not advice): ${LINES[0]}`);
  });

  it("sends the brief unchanged when AI is off, fails or is too slow", async () => {
    const plain = briefTelegramText(BRIEF);
    expect(await briefAiLines("me@example.com", BRIEF, { ...deps(), call: null })).toBeNull();
    const failed = await briefAiLines("me@example.com", BRIEF, deps({ call: vi.fn<AiCall>(async () => Promise.reject(new Anthropic.APIConnectionError({ message: "down" }))) }));
    expect(failed).toBeNull();
    expect(briefTelegramText(BRIEF, failed)).toBe(plain);
    expect(briefPushBody(BRIEF, failed)).toBe(briefPushBody(BRIEF));
    const slow = await briefAiLines("me@example.com", BRIEF, deps({ call: vi.fn<AiCall>(() => new Promise(() => {})) }), 5);
    expect(slow).toBeNull();
  });
});
