import type { CSSProperties } from "react";

// A symbol's mark: its first letter on a colour picked from the symbol (the same
// colour every time), as TradingView shows a symbol without a logo. No third-party
// logos. The colours are chart-series colours that keep white text readable.
const LOGO_COLORS = ["#2962ff", "#089981", "#f23645", "#ff6d00", "#9c27b0", "#00838f", "#e91e63", "#43a047", "#5d4037", "#546e7a", "#3949ab", "#c2185b"];

export function logoColor(symbol: string): string {
  let hash = 0;
  for (const char of symbol) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return LOGO_COLORS[hash % LOGO_COLORS.length];
}

export function SymbolLogo({ symbol, size = "md" }: { symbol: string; size?: "md" | "lg" }) {
  return (
    <span className={size === "lg" ? "tx-logo is-lg" : "tx-logo"} style={{ "--logo": logoColor(symbol) } as CSSProperties} aria-hidden>
      {symbol.slice(0, 1)}
    </span>
  );
}
