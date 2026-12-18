import type { Metadata } from "next";
import { PortfolioPage } from "@/terminal/PortfolioPage";

export const metadata: Metadata = {
  title: "Portfolio · BhaavScope",
  description: "Long term: the model portfolio and the Value screens.",
};

export default function Portfolio() {
  return <PortfolioPage />;
}
