import { istParts } from "@/core/market/session";

// The idea notebook's scorecard: how a saved idea played out, from daily bars
// after it was saved. Pure (tested in score.test.ts); the server feeds it bars
// from the Market Data Hub (src/server/services/ideas.ts).
//
// Counting sessions. The reference is the price when the idea was saved. A
// session counts once all of it came after the save: the day of the save
// counts only when the idea was saved before the 09:15 open; later that day
// we don't know the path after the save, so it is skipped (for moves and for
// levels alike). Session n's move is its close against the reference, signed
// by the idea's side ("down" ideas gain when price falls). NIFTY's move over
// the same sessions (from the last close before them) gives "vs NIFTY".
//
// Levels. With a stop and/or a target, the first session whose range reaches
// one decides; a session that reaches both is "both" (daily bars can't say
// which came first). Prices are unadjusted: a split inside the window would
// show as a move (rare within 20 sessions).

export type IdeaSide = "up" | "down" | "watch";

/** A daily bar: `t` is the UTC midnight of its IST date (the hub's stamp). */
export interface IdeaBar {
  t: number;
  o: number;
  h: number;
  l: number;
  c: number;
}

export interface IdeaInput {
  side: IdeaSide;
  refPrice: number;
  /** When the idea was saved (epoch ms). */
  createdAt: number;
  stop?: number | null;
  target?: number | null;
}

/** Sessions after the save at which a move is reported. */
export const IDEA_HORIZONS = [1, 5, 20] as const;

/** A finished "up"/"down" idea without levels: right past +1 %, wrong past −1 % (at the last horizon). */
export const FLAT_BAND_PCT = 1;

export type IdeaVerdict = "pending" | "right" | "wrong" | "flat" | "watch";

export interface IdeaMove {
  sessions: number;
  /** Signed by side, in % (null until that session closed). */
  pct: number | null;
  /** `pct` minus NIFTY's move over the same sessions, signed the same way (null without NIFTY bars). */
  vsNifty: number | null;
}

export interface IdeaScore {
  /** Sessions fully after the save so far. */
  sessions: number;
  moves: IdeaMove[];
  /** The move so far (the last closed session), signed by side. */
  nowPct: number | null;
  /** Best and worst close-to-reference moves so far, signed by side. */
  best: number | null;
  worst: number | null;
  /** Which level was reached first; "none" without levels; "open" while neither has. */
  levels: "target" | "stop" | "both" | "open" | "none";
  /** Sessions after the save when the level was reached. */
  levelSession: number | null;
  verdict: IdeaVerdict;
}

const signOf = (side: IdeaSide) => (side === "down" ? -1 : 1);
const pctMove = (from: number, to: number) => ((to - from) / from) * 100;
const round2 = (value: number) => Math.round(value * 100) / 100;

/** The bars that count for an idea saved at `createdAt` (see the header), oldest first. */
export function sessionsAfter(bars: readonly IdeaBar[], createdAt: number): IdeaBar[] {
  const { day, minutes } = istParts(createdAt);
  const beforeOpen = minutes < 9 * 60 + 15;
  return [...bars].sort((a, b) => a.t - b.t).filter((bar) => bar.t > day || (beforeOpen && bar.t === day));
}

export function scoreIdea(idea: IdeaInput, bars: readonly IdeaBar[], nifty: readonly IdeaBar[] = []): IdeaScore {
  const after = sessionsAfter(bars, idea.createdAt);
  const sign = signOf(idea.side);
  const signed = (close: number) => round2(sign * pctMove(idea.refPrice, close));

  // NIFTY over the same sessions: from its last close before the first counted session.
  const niftySorted = [...nifty].sort((a, b) => a.t - b.t);
  const firstDay = after[0]?.t;
  const niftyBase = firstDay === undefined ? undefined : [...niftySorted].reverse().find((bar) => bar.t < firstDay)?.c;
  const niftyOn = new Map(niftySorted.map((bar) => [bar.t, bar.c]));

  const moves: IdeaMove[] = IDEA_HORIZONS.map((sessions) => {
    const bar = after[sessions - 1];
    if (!bar) return { sessions, pct: null, vsNifty: null };
    const pct = signed(bar.c);
    const niftyClose = niftyOn.get(bar.t);
    const vsNifty = niftyBase && niftyClose !== undefined ? round2(pct - sign * pctMove(niftyBase, niftyClose)) : null;
    return { sessions, pct, vsNifty };
  });

  const closes = after.map((bar) => signed(bar.c));
  const stop = idea.stop ?? null;
  const target = idea.target ?? null;
  let levels: IdeaScore["levels"] = stop === null && target === null ? "none" : "open";
  let levelSession: number | null = null;
  if (levels === "open" && idea.side !== "watch") {
    const up = idea.side === "up";
    for (let i = 0; i < after.length; i += 1) {
      const bar = after[i];
      const hitTarget = target !== null && (up ? bar.h >= target : bar.l <= target);
      const hitStop = stop !== null && (up ? bar.l <= stop : bar.h >= stop);
      if (!hitTarget && !hitStop) continue;
      levels = hitTarget && hitStop ? "both" : hitTarget ? "target" : "stop";
      levelSession = i + 1;
      break;
    }
  }

  const last = IDEA_HORIZONS[IDEA_HORIZONS.length - 1];
  let verdict: IdeaVerdict = "pending";
  if (idea.side === "watch") verdict = "watch";
  else if (levels === "target") verdict = "right";
  else if (levels === "stop") verdict = "wrong";
  else if (levels === "both") verdict = "flat";
  else if (after.length >= last) {
    const final = closes[last - 1];
    verdict = final >= FLAT_BAND_PCT ? "right" : final <= -FLAT_BAND_PCT ? "wrong" : "flat";
  }

  return {
    sessions: after.length,
    moves,
    nowPct: closes.length ? closes[closes.length - 1] : null,
    best: closes.length ? Math.max(...closes) : null,
    worst: closes.length ? Math.min(...closes) : null,
    levels,
    levelSession,
    verdict,
  };
}

export interface TagStats {
  tag: string;
  ideas: number;
  /** Ideas with a verdict (right, wrong or flat). */
  decided: number;
  right: number;
  /** right ÷ decided, in % (null when none decided). */
  hitRate: number | null;
  /** Mean signed move after 5 and 20 sessions over the ideas that have one. */
  avg5: number | null;
  avg20: number | null;
}

const mean = (values: number[]) => (values.length ? round2(values.reduce((sum, value) => sum + value, 0) / values.length) : null);

/** Per tag ("" = untagged) and "All", most ideas first; watch ideas count but have no verdict. */
export function tagStats(ideas: ReadonlyArray<{ tag: string; score: IdeaScore }>): TagStats[] {
  const groups = new Map<string, Array<{ score: IdeaScore }>>();
  for (const idea of ideas) {
    for (const key of new Set(["All", idea.tag])) {
      const list = groups.get(key) ?? [];
      list.push(idea);
      groups.set(key, list);
    }
  }
  const stats = [...groups.entries()].map(([tag, list]): TagStats => {
    const decided = list.filter(({ score }) => score.verdict === "right" || score.verdict === "wrong" || score.verdict === "flat");
    const right = decided.filter(({ score }) => score.verdict === "right").length;
    const moveAt = (sessions: number) => list.flatMap(({ score }) => (score.verdict === "watch" ? [] : (score.moves.find((move) => move.sessions === sessions)?.pct ?? []) as number[]));
    return { tag, ideas: list.length, decided: decided.length, right, hitRate: decided.length ? round2((right / decided.length) * 100) : null, avg5: mean(moveAt(5)), avg20: mean(moveAt(20)) };
  });
  return stats.sort((a, b) => (a.tag === "All" ? -1 : b.tag === "All" ? 1 : b.ideas - a.ideas || a.tag.localeCompare(b.tag)));
}
