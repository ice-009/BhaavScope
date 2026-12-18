"use client";

import { useEffect, useState } from "react";
import type { AiBriefResponse } from "@/contracts/api";
import { briefSummary, useAiEnabled } from "@/client/aiFeed";
import { EmptyState, Glyph, Pill, Section } from "./kit";
import { asOfLabel } from "./AiExplain";
import "./ai.css";

// The brief's AI summary (#166): 2–3 lines on top of /brief, written by Claude
// from the brief's own numbers (src/server/ai/briefSummary.ts). Nothing at all
// without a key, and nothing when Claude is capped or fails: the brief below
// is unchanged either way. Labelled "AI · from BhaavScope data as of … · Not advice".

/** "✦ AI · from BhaavScope data as of 08:45 IST · Not advice", the label every AI text here carries. */
export function AiStamp({ asOf, cached }: { asOf: number | null; cached?: boolean }) {
  return (
    <span className="tx-ai-stamp">
      <Pill tone="accent" icon={<span aria-hidden="true">✦</span>}>
        AI
      </Pill>
      <small>
        {asOf ? `from BhaavScope data as of ${asOfLabel(asOf)}` : "from BhaavScope data"}
        {cached ? " · saved answer" : ""} · <span className="tx-ai-nowrap">Not advice</span>
      </small>
    </span>
  );
}

/** Numbers Claude used that aren't in the data, as a warning pill. */
export function Unverified({ numbers }: { numbers: string[] }) {
  if (!numbers.length) return null;
  return (
    <Pill tone="warn" icon={<Glyph.warning size={12} />} title="These numbers aren't in BhaavScope's data: Claude may have made them up.">
      Unverified: {numbers.join(", ")}
    </Pill>
  );
}

/** The AI summary section of the brief page; `day` re-asks when another day's brief loads. */
export function BriefAiSummary({ day }: { day: number }) {
  return useAiEnabled() ? <Summary day={day} /> : null;
}

function Summary({ day }: { day: number }) {
  const [answer, setAnswer] = useState<{ day: number; value: AiBriefResponse } | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    briefSummary(controller.signal)
      .then((value) => !controller.signal.aborted && setAnswer({ day, value }))
      .catch(() => !controller.signal.aborted && setAnswer({ day, value: { status: "error", error: "" } }));
    return () => controller.abort();
  }, [day]);
  const value = answer?.day === day ? answer.value : null;
  // Off, capped or failed: the brief is shown exactly as without AI.
  if (value && value.status !== "ok") return null;
  return (
    <Section title="AI summary" className="tx-ai-brief" meta={<AiStamp asOf={value?.asOf ?? null} cached={value?.cached} />}>
      {!value ? (
        <EmptyState inline kind="loading" title="Writing the summary" />
      ) : (
        <>
          <ul className="tx-ai-lines">
            {value.lines.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
          <Unverified numbers={value.unverified} />
        </>
      )}
    </Section>
  );
}
