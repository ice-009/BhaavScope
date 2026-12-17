import { describe, expect, it } from "vitest";
import { IDEA_HORIZONS, scoreIdea, sessionsAfter, tagStats, type IdeaBar, type IdeaScore } from "./score";

const DAY = 86_400_000;
const d0 = Date.UTC(2026, 11, 7); // Monday 7 Dec 2026 (IST date key)
const ist = (day: number, hh: number, mm = 0) => day + (hh * 60 + mm - 330) * 60_000;
/** n weekday-ish bars from day d0 + start, closing at closes[i]. */
const bars = (closes: number[], start = 0, range = 1): IdeaBar[] => closes.map((c, i) => ({ t: d0 + (start + i) * DAY, o: c, h: c + range, l: c - range, c }));

describe("sessionsAfter", () => {
  const list = bars([100, 101, 102]);
  it("skips the day of the save when it was saved during the session", () => {
    expect(sessionsAfter(list, ist(d0, 11)).map((bar) => bar.c)).toEqual([101, 102]);
  });
  it("counts that day when saved before the open", () => {
    expect(sessionsAfter(list, ist(d0, 8, 30)).map((bar) => bar.c)).toEqual([100, 101, 102]);
  });
});

describe("scoreIdea", () => {
  it("reports signed moves at 1, 5 and 20 sessions and vs NIFTY", () => {
    const closes = Array.from({ length: 21 }, (_, i) => 100 + i); // saved day + 20 sessions
    const nifty = bars(Array.from({ length: 21 }, () => 1000));
    nifty[20] = { ...nifty[20], c: 1010 }; // NIFTY +1 % by session 20
    const score = scoreIdea({ side: "up", refPrice: 100, createdAt: ist(d0, 12) }, bars(closes), nifty);
    expect(score.sessions).toBe(20);
    expect(score.moves).toEqual([
      { sessions: 1, pct: 1, vsNifty: 1 },
      { sessions: 5, pct: 5, vsNifty: 5 },
      { sessions: 20, pct: 20, vsNifty: 19 },
    ]);
    expect(score).toMatchObject({ nowPct: 20, best: 20, worst: 1, levels: "none", verdict: "right" });
  });

  it("signs a down idea so a fall is a gain, and stays pending before the last horizon", () => {
    const score = scoreIdea({ side: "down", refPrice: 100, createdAt: ist(d0, 12) }, bars([100, 98, 97]));
    expect(score.moves[0]).toEqual({ sessions: 1, pct: 2, vsNifty: null });
    expect(score.moves[1].pct).toBeNull();
    expect(score).toMatchObject({ sessions: 2, nowPct: 3, verdict: "pending" });
  });

  it("decides by the level reached first, and calls a bar that reaches both 'both'", () => {
    const base = { side: "up" as const, refPrice: 100, createdAt: ist(d0, 12), stop: 95, target: 106 };
    expect(scoreIdea(base, bars([100, 102, 105, 103], 0, 1))).toMatchObject({ levels: "target", levelSession: 2, verdict: "right" });
    expect(scoreIdea(base, bars([100, 96, 94], 0, 1))).toMatchObject({ levels: "stop", levelSession: 1, verdict: "wrong" });
    expect(scoreIdea(base, bars([100, 100], 0, 7))).toMatchObject({ levels: "both", verdict: "flat" });
    expect(scoreIdea(base, bars([100, 101], 0, 1))).toMatchObject({ levels: "open", verdict: "pending" });
    // A short: the target is below.
    expect(scoreIdea({ ...base, side: "down", stop: 104, target: 96 }, bars([100, 97, 95], 0, 0.5))).toMatchObject({ levels: "target", levelSession: 2 });
  });

  it("calls a flat finish flat and gives watch ideas no verdict", () => {
    const closes = [100, ...Array.from({ length: IDEA_HORIZONS[2] }, () => 100.5)];
    expect(scoreIdea({ side: "up", refPrice: 100, createdAt: ist(d0, 12) }, bars(closes)).verdict).toBe("flat");
    expect(scoreIdea({ side: "watch", refPrice: 100, createdAt: ist(d0, 12), target: 101 }, bars([100, 110])).verdict).toBe("watch");
  });

  it("has nothing to say before the first full session", () => {
    expect(scoreIdea({ side: "up", refPrice: 100, createdAt: ist(d0, 12) }, bars([100]))).toMatchObject({ sessions: 0, nowPct: null, best: null, verdict: "pending" });
  });
});

describe("tagStats", () => {
  const score = (verdict: IdeaScore["verdict"], pct5: number | null): IdeaScore => ({
    sessions: 5,
    moves: [{ sessions: 1, pct: null, vsNifty: null }, { sessions: 5, pct: pct5, vsNifty: null }, { sessions: 20, pct: null, vsNifty: null }],
    nowPct: null,
    best: null,
    worst: null,
    levels: "none",
    levelSession: null,
    verdict,
  });
  it("groups by tag with All first, a hit rate over decided ideas, and averages that skip watch ideas", () => {
    const stats = tagStats([
      { tag: "breakout", score: score("right", 4) },
      { tag: "breakout", score: score("wrong", -2) },
      { tag: "breakout", score: score("pending", 1) },
      { tag: "", score: score("watch", 10) },
    ]);
    expect(stats.map((row) => row.tag)).toEqual(["All", "breakout", ""]);
    expect(stats[1]).toEqual({ tag: "breakout", ideas: 3, decided: 2, right: 1, hitRate: 50, avg5: 1, avg20: null });
    expect(stats[0]).toMatchObject({ ideas: 4, avg5: 1 });
    expect(stats[2]).toMatchObject({ hitRate: null, avg5: null });
  });
});
