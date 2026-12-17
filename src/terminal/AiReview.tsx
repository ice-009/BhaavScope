"use client";

import { useEffect, useState } from "react";
import type { AiReviewPoint, AiReviewRange, AiReviewResponse } from "@/contracts/api";
import { reviewJournal, useAiEnabled } from "@/client/aiFeed";
import { Button, EmptyState, Pill, Segmented } from "./kit";
import { AiStamp, Unverified } from "./AiBrief";
import "./ai.css";

// "Review my journal" (#166) in the Coach: a ✦ button in the section's actions
// and, once pressed, a panel under the coach with Claude's review of the
// closed trades in a range (src/server/ai/journalReview.ts): up to three
// strengths, up to three patterns or mistakes with the trades they name, and
// one rule to try next week. Needs 8 closed trades in the range and says so
// otherwise. Nothing at all without a key.

const RANGES = [
  { value: "30d", label: "30 days" },
  { value: "90d", label: "90 days" },
  { value: "all", label: "All" },
] as const satisfies ReadonlyArray<{ value: AiReviewRange; label: string }>;

/** The ✦ Review button for the Coach's actions; nothing when AI is off. */
export function ReviewButton({ open, onToggle }: { open: boolean; onToggle: () => void }) {
  if (!useAiEnabled()) return null;
  return (
    <Button
      size="sm"
      variant="ghost"
      pressed={open}
      onClick={onToggle}
      aria-label="Review my journal with AI"
      title="Claude's review of your closed trades (AI, not advice)"
      icon={
        <span className="tx-ai-spark" aria-hidden="true">
          ✦
        </span>
      }
    >
      Review my journal
    </Button>
  );
}

/** The review panel, shown while the button is pressed. */
export function ReviewPanel() {
  return useAiEnabled() ? <Panel /> : null;
}

function Panel() {
  const [range, setRange] = useState<AiReviewRange>("90d");
  const [attempt, setAttempt] = useState(0);
  // The answer for one range and attempt; another range shows loading until it comes.
  const [result, setResult] = useState<{ key: string; answer: AiReviewResponse } | null>(null);
  const key = `${range}|${attempt}`;
  useEffect(() => {
    const controller = new AbortController();
    reviewJournal(range, controller.signal)
      .then((answer) => !controller.signal.aborted && setResult({ key, answer }))
      .catch((error: Error) => !controller.signal.aborted && setResult({ key, answer: { status: "error", error: error.message } }));
    return () => controller.abort();
  }, [key, range]);
  const answer = result?.key === key ? result.answer : null;
  return (
    <div className="tx-ai-review" role="region" aria-label="AI review of your journal">
      <div className="tx-ai-review-head">
        <AiStamp asOf={answer?.status === "ok" ? answer.asOf : null} cached={answer?.status === "ok" && answer.cached} />
        <Segmented size="sm" label="Trades closed in" options={RANGES} value={range} onChange={setRange} />
      </div>
      <Body answer={answer} onRetry={() => setAttempt((n) => n + 1)} />
    </div>
  );
}

function Body({ answer, onRetry }: { answer: AiReviewResponse | null; onRetry: () => void }) {
  if (!answer) return <EmptyState compact kind="loading" title="Claude is reading your trades" />;
  if (answer.status === "off")
    return (
      <EmptyState compact title="AI is off">
        The server has no Anthropic API key.
      </EmptyState>
    );
  if (answer.status === "few")
    return (
      <EmptyState compact title={`Needs ${answer.needed} closed trades`}>
        {answer.trades === 0 ? "None closed in this range." : `Only ${answer.trades} closed in this range.`}
      </EmptyState>
    );
  if (answer.status === "capped")
    return (
      <EmptyState compact kind="closed" title="Daily AI limit reached">
        {answer.usedToday.toLocaleString("en-IN")} of {answer.cap.toLocaleString("en-IN")} tokens used today.
      </EmptyState>
    );
  if (answer.status === "error")
    return (
      <EmptyState compact kind="error" title="Couldn't review" onRetry={onRetry}>
        {answer.error}
      </EmptyState>
    );
  const { review } = answer;
  return (
    <>
      <p className="tx-ai-review-meta">{answer.trades} closed trades reviewed.</p>
      {review.strengths.length > 0 && <Points title="Strengths" points={review.strengths} />}
      {review.patterns.length > 0 && <Points title="Patterns and mistakes" points={review.patterns} />}
      <div className="tx-ai-rule">
        <b>Rule to try next week</b>
        <p>{review.rule.text}</p>
        <small>{review.rule.why}</small>
      </div>
      <Unverified numbers={answer.unverified} />
      <small className="tx-ai-foot">Not advice. Claude can be wrong: check the trades it names.</small>
    </>
  );
}

function Points({ title, points }: { title: string; points: AiReviewPoint[] }) {
  return (
    <div className="tx-ai-list">
      <b>{title}</b>
      <ul>
        {points.map((point) => (
          <li key={point.text}>
            {point.text}
            {point.trades.length > 0 && (
              <span className="tx-ai-refs">
                {point.trades.map((ref) => (
                  <Pill key={ref}>{ref}</Pill>
                ))}
              </span>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
