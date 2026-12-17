"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTimeMachine } from "@/client/timeMachine";
import { BacktestPanel } from "./BacktestPanel";
import { ComparePanel } from "./ComparePanel";
import { DOCK_VIEWS, useDockCounts } from "./Dock";
import { FlowPanel } from "./FlowPanel";
import { HighLowPanel } from "./HighLowPanel";
import { IdeasPanel } from "./IdeasPanel";
import { LabPanel } from "./LabPanel";
import { PaperPanel } from "./PaperPanel";
import { PlanPanel } from "./PlanPanel";
import { ScreenerPanel } from "./ScreenerPanel";
import { LiveOnly } from "./TimeMachine";
import { cx } from "./kit";
import { TRADING_GROUPS, hrefOf, viewOfPath, type DockView } from "./shellModel";
import { updateScreener } from "./store";
import "./workspace.css";

// The Trading page (#191): short-term work, one section at a time, with the chart as a
// preview beside it (the shell's, see Terminal.tsx). Sections, grouped in the side nav:
// Today (the BTST/swing plan), Intraday (Flow), Positions; Setups, Day high/low, Compare;
// Ideas, Journal; and the Evidence: Backtest and the Signal Lab. Each has its own URL.

/** Sections that read today's data or periods up to today: off in the Time Machine, with the reason. */
const PAST_OFF: Partial<Record<DockView, string>> = {
  ideas: "Your idea notebook (it scores up to today)",
  compare: "Compare (it scores today's data)",
  highlow: "The Day High/Low scan (it is live)",
  backtest: "The backtester (its periods run up to today)",
  lab: "The Signal Lab (its periods run up to today)",
};

export function TradingPage() {
  const pathname = usePathname();
  const view = viewOfPath(pathname) ?? "plan";
  const counts = useDockCounts();
  const pastDay = useTimeMachine((state) => state.asOf !== null);

  const navRef = useRef<HTMLElement>(null);

  // Remember the open section (⌘K, a return to Trading, the ‹ › arrows' list).
  useEffect(() => {
    updateScreener({ view });
  }, [view]);

  // Narrow windows show the nav as a strip: keep the open section in view (only the strip scrolls, #139).
  useEffect(() => {
    const strip = navRef.current;
    const link = strip?.querySelector<HTMLElement>(".tx-secnav-link.is-active");
    if (!strip || !link || strip.scrollWidth <= strip.clientWidth) return;
    const box = strip.getBoundingClientRect();
    const at = link.getBoundingClientRect();
    if (at.left < box.left || at.right > box.right) strip.scrollBy({ left: at.left - box.left - (box.width - at.width) / 2 });
  }, [view]);

  return (
    <div className="tx-workpage">
      <nav ref={navRef} className="tx-secnav" aria-label="Trading sections">
        {TRADING_GROUPS.map((group) => (
          <div key={group.label} className="tx-secnav-group" role="group" aria-label={group.label}>
            <span className="tx-secnav-head">{group.label}</span>
            {group.sections.map((section) => {
              const count = counts.views[section.view];
              const active = section.view === view;
              return (
                <Link key={section.view} href={hrefOf(section.view)} className={cx("tx-secnav-link", active && "is-active")} aria-current={active ? "page" : undefined}>
                  {DOCK_VIEWS[section.view].label}
                  {count ? <span className="tx-secnav-count">{count}</span> : null}
                </Link>
              );
            })}
          </div>
        ))}
      </nav>
      <div className="tx-workpage-body">
        <TradingSection view={view} pastDay={pastDay} />
      </div>
    </div>
  );
}

function TradingSection({ view, pastDay }: { view: DockView; pastDay: boolean }) {
  const off = pastDay ? PAST_OFF[view] : undefined;
  if (off) return <LiveOnly what={off} />;
  switch (view) {
    case "positions":
      return pastDay ? <PaperPanel /> : <PlanPanel part="positions" />;
    case "ideas":
      return <IdeasPanel />;
    case "journal":
      return <PlanPanel part="journal" />;
    case "flow":
      return <FlowPanel />;
    case "compare":
      return <ComparePanel />;
    case "highlow":
      return <HighLowPanel />;
    case "screener":
      return <ScreenerPanel />;
    case "backtest":
      return <BacktestPanel />;
    case "lab":
      return <LabPanel />;
    default:
      return <PlanPanel part="today" />;
  }
}
