import { describe, expect, it } from "vitest";
import type { IdeaScore } from "@/core/ideas/score";
import { knownTags, levelsText, moveAt, pctText, recordLine, verdictView } from "./ideaModel";

const score = (patch: Partial<IdeaScore> = {}): IdeaScore => ({
  sessions: 5,
  moves: [
    { sessions: 1, pct: 1.234, vsNifty: 0.5 },
    { sessions: 5, pct: -2, vsNifty: null },
    { sessions: 20, pct: null, vsNifty: null },
  ],
  nowPct: -2,
  best: 1.2,
  worst: -2,
  levels: "none",
  levelSession: null,
  verdict: "pending",
  ...patch,
});

describe("ideaModel", () => {
  it("formats moves signed, with vs NIFTY in the tooltip", () => {
    expect(pctText(1.234)).toBe("+1.23 %");
    expect(pctText(null)).toBe("—");
    expect(moveAt(score(), 1)).toEqual({ text: "+1.23 %", value: 1.234, title: "+0.50 % vs NIFTY over the same sessions" });
    expect(moveAt(score(), 5).title).toMatch(/NIFTY's move isn't known/);
    expect(moveAt(score(), 20)).toMatchObject({ text: "—", value: null });
    expect(moveAt(null, 1).text).toBe("—");
  });

  it("names the level reached first", () => {
    expect(levelsText({ side: "up", score: score({ levels: "target", levelSession: 3 }) })).toBe("Target in 3");
    expect(levelsText({ side: "up", score: score({ levels: "open" }) })).toBe("Open");
    expect(levelsText({ side: "up", score: score() })).toBe("");
    expect(levelsText({ side: "watch", score: score({ levels: "open" }) })).toBe("");
  });

  it("labels verdicts and sums up the record", () => {
    expect(verdictView(score({ verdict: "right" }))).toMatchObject({ label: "Right", tone: "pos" });
    expect(verdictView(null).label).toBe("—");
    expect(recordLine([{ tag: "All", ideas: 9, decided: 7, right: 4, hitRate: 57.14, avg5: null, avg20: null }])).toBe("4 of 7 right · 57 %");
    expect(recordLine([{ tag: "All", ideas: 2, decided: 0, right: 0, hitRate: null, avg5: null, avg20: null }])).toBeNull();
  });

  it("suggests tags by use", () => {
    expect(knownTags([{ tag: "b" }, { tag: "a" }, { tag: "b" }, { tag: "" }])).toEqual(["b", "a"]);
  });
});
