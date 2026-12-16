"use client";

import { useEffect, useState } from "react";
import type { EvidenceResponse, TradesResponse } from "@/contracts/api";
import type { Plan } from "@/core/plan/builder";
import type { MarketState } from "@/core/plan/evidence";
import { formatPrice } from "@/core/format";
import { isPlanPreview } from "@/core/plan/preview";
import { BTST_WINDOW } from "@/core/screener/btstAlerts";
import { SCREEN_MAP } from "@/core/screener/screens";
import { usePlanFeed } from "@/client/planFeed";
import { Button, Callout, EmptyState, Glyph, InfoTip, Pill } from "./kit";
import { updateScreener, useTerminal } from "./store";
import { openOnChart } from "./chartSupports";
import { Icons } from "./icons";
import { IdeaCard } from "./PlanIdeaCard";
import { clockLabel, signedPct } from "./planFormat";

type Ready = Extract<EvidenceResponse, { status: "ready" }>;

/** The time now, re-read every 30 s (the plan's wording changes at the close window). */
function useNow(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);
  return now;
}

const BUY_WINDOW = "3:15–3:25 PM";

export function TodaysPlan({
  plan,
  state,
  evidence,
  trades,
  live,
}: {
  plan: Plan | null;
  state: MarketState | null;
  evidence: Ready | null;
  trades: TradesResponse | null;
  live: boolean;
}) {
  const universe = useTerminal((s) => s.screener.universe);
  const evidenceStatus = usePlanFeed((feed) => feed.evidence?.status);
  const now = useNow();
  const inSession = isPlanPreview(live, now);
  const preview = inSession && Boolean(plan?.ideas.length);
  const btstEligible = Boolean(plan?.eligible.some((id) => SCREEN_MAP[id]?.group === "btst"));
  const finalAt = clockLabel(BTST_WINDOW.from);

  return (
    <section className="tx-plan-col tx-plan-section tx-plan-today tx-today-card" aria-label="Trading">
      <header className="tx-today-heading">
        <span><Icons.trending size={19} /></span>
        <h3>Trading<small>Short term</small></h3>
        {plan && plan.ideas.length > 0 && <Pill icon={<Glyph.clock size={12} />}>Buy {BUY_WINDOW}</Pill>}
      </header>
      {state === "down" && (
        <Callout kind="warning" title="Downtrend market" className="tx-plan-callout">
          {plan && !plan.eligible.length ? "No long setup held up in it." : "Only setups that held up in it."}
          <InfoTip label="About the downtrend">NIFTY is below its 200-day average. In this market most long setups lost money over the last five years, so only the ones that held up in it are listed.</InfoTip>
        </Callout>
      )}
      {preview && (
        <Callout kind="info" title="Preview at live prices" className="tx-plan-callout">
          Final at {finalAt}: take what still matches.
          <InfoTip label="About the preview">
            These setups were tested on closing prices, so the plan is final at {finalAt}: take an idea only if it still matches then. A stock already up a lot today can fade by the close and drop out.
          </InfoTip>
        </Callout>
      )}
      {!evidence ? (
        evidenceStatus === "error" ? (
          <EmptyState kind="error" compact title="No evidence, no plan">
            It needs daily history from the Market Data Hub.
          </EmptyState>
        ) : (
          <EmptyState kind="loading" compact title="Testing the screens">
            About 10 seconds, the first time each day.
          </EmptyState>
        )
      ) : !plan ? (
        <EmptyState kind="loading" compact title="Waiting for matches" />
      ) : !plan.eligible.length ? (
        <EmptyState compact icon={<Glyph.moon size={22} />} title="Not trading today">
          No setup passed the test in this market.
        </EmptyState>
      ) : plan.freeSlots === 0 ? (
        <EmptyState compact icon={<Glyph.check size={22} />} title="All slots in use">
          New ideas appear when a trade closes.
        </EmptyState>
      ) : !plan.ideas.length && !plan.unsized.length && plan.correlated.length > 0 ? (
        <EmptyState compact title="Cluster at its risk budget">
          Every match moves with what you hold.
        </EmptyState>
      ) : !plan.ideas.length && !plan.unsized.length ? (
        <EmptyState compact title="No matches right now">
          The screener re-checks during the session.
          <InfoTip label="Setups in play">
            Setups that work in this market: {plan.eligible.map((id) => SCREEN_MAP[id]?.name).join(", ")}.
            {inSession && btstEligible ? ` The BTST setups judge the day's close, so most of their matches appear only in the last hour: the plan is final at ${finalAt}.` : ""}
          </InfoTip>
        </EmptyState>
      ) : !plan.ideas.length ? (
        <>
          <div className="tx-today-summary">
            <strong>Watch only · {plan.unsized.length} {plan.unsized.length === 1 ? "match" : "matches"}</strong>
            <span>Outside current sizing limits</span>
          </div>
          <div className="tx-today-row tx-today-labels"><span>Stock / setup</span><span>Scan (₹)</span><span>Day</span></div>
          {plan.unsized.map(({ symbol, row, screenId }) => (
            <button key={symbol} type="button" className="tx-today-row" onClick={() => openOnChart({ symbol, dip: null })}>
              <span><b>{symbol}</b><small>{SCREEN_MAP[screenId].name}</small></span>
              <span>{formatPrice(row.close)}</span>
              <span className={`tx-tone ${row.changePct >= 0 ? "tone-pos" : "tone-neg"}`}>{signedPct(row.changePct)}</span>
            </button>
          ))}
        </>
      ) : (
        <ol className="tx-plan-ideas" aria-label="Ideas to take">
          {plan.ideas.map((idea, i) => (
            <IdeaCard key={idea.symbol} idea={idea} rank={i + 1} evidence={evidence} trades={trades} />
          ))}
        </ol>
      )}
      {universe !== "fno" && plan && (
        <Callout
          kind="warning"
          title="Explore isn't on F&O"
          className="tx-plan-callout"
          action={
            <Button size="sm" onClick={() => updateScreener({ universe: "fno" })}>
              Use the F&amp;O list
            </Button>
          }
        >
          Stocks without futures are left out.
        </Callout>
      )}
    </section>
  );
}
