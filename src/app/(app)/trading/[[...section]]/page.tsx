import type { Metadata } from "next";
import { TradingPage } from "@/terminal/TradingPage";

export const metadata: Metadata = {
  title: "Trading · Tradex",
  description: "Short term: today's plan, intraday Flow, setups, positions, ideas, journal and the evidence.",
};

export default function Trading() {
  return <TradingPage />;
}
