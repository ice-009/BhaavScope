import type { IdeaDto } from "@/contracts/api";
import type { IdeaScore, IdeaSide, TagStats } from "@/core/ideas/score";
import { signed, type Tone } from "./kit";

// How the idea notebook shows an idea (IdeasPanel.tsx). Pure; tested in ideaModel.test.ts.

export const SIDE_VIEW: Record<IdeaSide, { label: string; glyph: string; tone: Tone }> = {
  up: { label: "Up", glyph: "↑", tone: "pos" },
  down: { label: "Down", glyph: "↓", tone: "neg" },
  watch: { label: "Watch", glyph: "◎", tone: "neutral" },
};

const VERDICT_VIEW: Record<IdeaScore["verdict"], { label: string; tone: Tone; title: string }> = {
  pending: { label: "Running", tone: "neutral", title: "Not decided yet: a level not reached and fewer than 20 sessions since you saved it" },
  right: { label: "Right", tone: "pos", title: "The target came first, or it moved your way by more than 1 % over 20 sessions" },
  wrong: { label: "Wrong", tone: "neg", title: "The stop came first, or it moved against you by more than 1 % over 20 sessions" },
  flat: { label: "Flat", tone: "warn", title: "Within ±1 % after 20 sessions, or one session reached both levels" },
  watch: { label: "Watching", tone: "neutral", title: "A watch idea has no direction, so no verdict" },
};

export const verdictView = (score: IdeaScore | null) => (score ? VERDICT_VIEW[score.verdict] : { label: "—", tone: "neutral" as Tone, title: "No score: the daily bars couldn't be read" });

/** "+2.40 %" (signed by the idea's side), "—" when there is none. */
export const pctText = (value: number | null | undefined) => (value === null || value === undefined ? "—" : `${signed(value)} %`);

/** The move after `sessions` sessions, with "vs NIFTY" for its tooltip. */
export function moveAt(score: IdeaScore | null, sessions: number): { text: string; value: number | null; title: string } {
  const move = score?.moves.find((entry) => entry.sessions === sessions);
  if (!move || move.pct === null) return { text: "—", value: null, title: `Shows once ${sessions} session${sessions === 1 ? "" : "s"} closed after you saved it` };
  return { text: pctText(move.pct), value: move.pct, title: move.vsNifty === null ? "NIFTY's move isn't known for these sessions" : `${pctText(move.vsNifty)} vs NIFTY over the same sessions` };
}

/** "Target in 3", "Stop in 1", "Both in 2", "Open", "" without levels. */
export function levelsText(idea: Pick<IdeaDto, "side" | "score">): string {
  const score = idea.score;
  if (!score || score.levels === "none" || idea.side === "watch") return "";
  if (score.levels === "open") return "Open";
  const name = score.levels === "target" ? "Target" : score.levels === "stop" ? "Stop" : "Both";
  return `${name} in ${score.levelSession}`;
}

/** The record's one-line summary: "4 of 7 right · 57 %", or null before any idea is decided. */
export function recordLine(stats: readonly TagStats[]): string | null {
  const all = stats.find((row) => row.tag === "All");
  if (!all || !all.decided) return null;
  return `${all.right} of ${all.decided} right · ${Math.round(all.hitRate ?? 0)} %`;
}

/** Tags you've used, most used first (for the dialog's suggestions). */
export function knownTags(ideas: readonly Pick<IdeaDto, "tag">[]): string[] {
  const counts = new Map<string, number>();
  for (const { tag } of ideas) if (tag) counts.set(tag, (counts.get(tag) ?? 0) + 1);
  return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([tag]) => tag);
}
