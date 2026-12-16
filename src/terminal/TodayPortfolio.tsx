"use client";

import { useState } from "react";
import { useValueScreen } from "@/client/valueFeed";
import { openOnChart } from "./chartSupports";
import { openDockView } from "./Dock";
import { Icons } from "./icons";
import { Button, EmptyState } from "./kit";
import { usePrefs } from "./uiPrefs";
import { dayLabel, pct, price } from "./valueModel";

export function TodayPortfolio() {
  const { data, loading, retry } = useValueScreen();
  const profileId = usePrefs((prefs) => prefs.valueProfile);
  const [expanded, setExpanded] = useState(false);
  const screen = data?.status === "ready" ? data.screen : null;
  const profiles = screen?.profiles ?? [];
  const profile = profiles.find((item) => item.id === profileId) ?? profiles.find((item) => item.id === "balanced") ?? profiles[0];
  const holdings = [...(profile?.holdings ?? [])].sort((a, b) => b.weight - a.weight);
  const visible = expanded ? holdings : holdings.slice(0, 5);

  return (
    <section className="tx-plan-col tx-today-card tx-today-portfolio" aria-label="Portfolio">
      <header className="tx-today-heading">
        <span><Icons.star size={19} /></span>
        <h3>Portfolio<small>Long term</small></h3>
        <Button size="sm" onClick={() => openDockView("value")}>Open Value</Button>
      </header>
      {!data || data.status === "syncing" ? (
        <EmptyState compact kind="loading" title="Building the model portfolio" />
      ) : data.status !== "ready" ? (
        <EmptyState compact title="Model portfolio unavailable" action={<Button size="sm" disabled={loading} onClick={retry}>Retry</Button>}>
          {data.status === "unavailable" && "Company fundamentals are unavailable."}
        </EmptyState>
      ) : !holdings.length ? (
        <EmptyState compact title="No model holdings for this profile" />
      ) : (
        <>
          <div className="tx-today-summary">
            <strong>{profile.label} model · {holdings.length} stocks</strong>
            <span>{dayLabel(data.screen.asOf)}</span>
          </div>
          <div className="tx-today-row tx-today-labels"><span>Stock</span><span>Price (₹)</span><span>Weight</span></div>
          {visible.map(({ symbol, weight }) => {
            const row = data.screen.rows.find((item) => item.symbol === symbol);
            return (
              <button className="tx-today-row" key={symbol} type="button" disabled={!row} onClick={() => row && openOnChart(row)}>
                <span><b>{symbol}</b><small>{row?.sector}</small></span>
                <span>{price(row?.price)}</span>
                <strong>{pct(weight, 1)}</strong>
              </button>
            );
          })}
          {holdings.length > 5 && (
            <button className="tx-today-more" type="button" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
              {expanded ? "Show top 5" : `View all ${holdings.length} stocks`}
            </button>
          )}
        </>
      )}
    </section>
  );
}
