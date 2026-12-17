"use client";

import { ValuePanel } from "./ValuePanel";
import "./workspace.css";

// The Portfolio page (#191): long-term investing. The Value screen with its own sections
// (overview, the model portfolio, shortlists, dips, explore, map, themes, market, compare),
// full width; a stock opened on the chart goes to the Chart page, with "← Portfolio" back.

export function PortfolioPage() {
  return (
    <div className="tx-workpage is-single">
      <div className="tx-workpage-body">
        <ValuePanel />
      </div>
    </div>
  );
}
