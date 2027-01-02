// Which options are liquid enough to trade, at two levels:
//   1. the underlying: a fixed list of the US stocks and ETFs with the most options volume
//   2. the contract: open interest and bid-ask width of each leg (see checkLeg)
import { bsDelta } from "./options.js";

/**
 * US stocks and ETFs averaging at least 20,000 option contracts a day on Cboe's four
 * exchanges (which see only part of US volume), 2026 year to date through 28 August.
 * Most active first. Source: macroption.com/stock-options-volume and /etf-options-volume.
 * Activity shifts, so refresh this list a few times a year.
 */
export const LIQUID_OPTIONS = {
  asOf: "2026-08-28",
  minDailyContracts: 20000,
  etfs: [
    "SPY", "QQQ", "IWM", "SLV", "IBIT", "TLT", "GLD", "TQQQ", "USO", "TSLL", "SMH", "SOXL", "ETHA", "GDX", "DRAM", "HYG", "XLE",
    "EEM", "XLF", "KWEB", "CONL", "SOXS", "IGV", "TSLR", "EWZ", "EWY", "EFA",
  ],
  stocks: [
    "NVDA", "TSLA", "AAPL", "AMZN", "MSFT", "INTC", "MU", "PLTR", "META", "MSTR", "AMD", "NFLX", "GOOGL", "SMCI", "SOFI", "MARA",
    "IREN", "SPCX", "ORCL", "AVGO", "HOOD", "NOK", "COIN", "GOOG", "NBIS", "CRWV", "ONDS", "TSM", "BMNR", "BABA", "SNDK", "MRVL",
    "GME", "ASTS", "HIMS", "WULF", "NOW", "BAC", "RKLB", "OPEN", "RIVN", "MRNA", "WMT", "NKE", "F", "CRCL", "AI", "PFE", "AAL",
    "PYPL", "BE", "CIFR", "APLD", "SNAP", "NIO", "UNH", "NU", "QCOM", "CORZ", "XOM", "RIOT", "POET", "UBER", "CRM",
  ],
};

const LIQUID = new Set([...LIQUID_OPTIONS.etfs, ...LIQUID_OPTIONS.stocks]);
export const hasLiquidOptions = (symbol) => LIQUID.has(String(symbol || "").trim().toUpperCase());

/** Why a strategy can't trade as options, or null when it can. CSV data is the user's own, so it isn't checked. */
export function optionsProblem({ market, symbol } = {}) {
  if (market === "csv") return null;
  if (market && market !== "stocks") return "Options are available for US stocks and ETFs. Switch the market to Stocks.";
  if (!hasLiquidOptions(symbol))
    return `Options are limited to the ${LIQUID.size} US stocks and ETFs with the most options trading, and ${symbol || "this symbol"} isn't one of them. Pick another symbol or trade shares.`;
  return null;
}

// ---- Listed contracts ----------------------------------------------------------

export const CONTRACT_LIMITS = {
  minOpenInterest: 100, // contracts outstanding
  maxSpreadPct: 10, // bid-ask width as % of the mid price...
  maxSpreadAbs: 0.05, // ...unless it's no more than this many dollars, for cheap options
  maxQuoteAgeDays: 4, // covers long weekends; anything older means nobody is quoting it
  currentQuoteMinutes: 20, // older than this, prices are labeled as not current
};

/** Liquidity problems with one listed contract ({ bid, ask, openInterest, quoteAge in seconds }); empty = liquid. */
export function checkLeg(c) {
  const problems = [];
  if (!(c.openInterest >= CONTRACT_LIMITS.minOpenInterest)) problems.push(`only ${c.openInterest || 0} contracts open`);
  if (!(c.bid > 0) || !(c.ask >= c.bid)) problems.push("no two-sided quote");
  else {
    const width = c.ask - c.bid;
    const pct = (width / ((c.ask + c.bid) / 2)) * 100;
    if (width > CONTRACT_LIMITS.maxSpreadAbs + 1e-9 && pct > CONTRACT_LIMITS.maxSpreadPct) problems.push(`bid-ask gap is ${pct.toFixed(0)}% of the price`);
  }
  if (c.quoteAge > CONTRACT_LIMITS.maxQuoteAgeDays * 86400) problems.push(`last quote is ${Math.floor(c.quoteAge / 86400)} days old`);
  return problems;
}

const DELTA_TOLERANCE = 0.07; // how far from the target delta a more liquid contract may be

/**
 * Pick listed contracts for a structure from one expiry's chain.
 *   chain: [{ symbol, type, strike, bid, ask, delta, iv, openInterest, volume, quoteAge }], one type and expiry
 * The bought leg aims for the target delta, and a spread's sold leg for `spreadWidth` further
 * out. If the closest contracts aren't liquid, nearby ones are tried (delta within 0.07, width
 * within half the target). Returns the closest match with `liquid: false` when none passes, or
 * null when the chain can't form the structure. `premium` (buy at the ask, sell at the bid) is
 * null when the quotes don't give a usable price.
 */
export function pickContracts(chain, { S, T, direction, options }) {
  const type = direction === "short" ? "put" : "call";
  const sizeOfDelta = (c) => {
    if (Number.isFinite(c.delta)) return Math.abs(c.delta);
    return c.iv > 0 ? Math.abs(bsDelta(type, S, c.strike, T, options.ratePct / 100, c.iv)) : null;
  };
  // Closest first; always keeps the closest one, even when it's outside the tolerance
  const nearest = (list, dist, tolerance) =>
    list.map((c) => ({ c, d: dist(c) })).sort((a, b) => a.d - b.d).filter((x, i) => i === 0 || x.d <= tolerance + 1e-9).map((x) => x.c);
  const side = chain.filter((c) => c.type === type);
  const evaluate = (legs) => {
    const checked = legs.map((l) => ({ ...l, problems: checkLeg(l) }));
    const width = legs.length > 1 ? Math.abs(legs[1].strike - legs[0].strike) : null;
    const debit = legs.reduce((sum, l) => sum + (l.side > 0 ? l.ask : -l.bid), 0);
    const usable = legs.every((l) => l.bid > 0 && l.ask >= l.bid) && debit > 0 && (width == null || debit < width);
    return { type, legs: checked, width, premium: usable ? debit : null, liquid: usable && checked.every((l) => !l.problems.length) };
  };

  let closest = null;
  const buys = nearest(side.filter((c) => sizeOfDelta(c) != null), (c) => Math.abs(sizeOfDelta(c) - options.delta), DELTA_TOLERANCE);
  for (const buy of buys) {
    const out = (c) => (type === "call" ? c.strike - buy.strike : buy.strike - c.strike);
    const sells = options.structure === "spread"
      ? nearest(side.filter((c) => out(c) > 0), (c) => Math.abs(out(c) - options.spreadWidth), options.spreadWidth / 2)
      : [null];
    for (const sell of sells) {
      const found = evaluate([{ ...buy, side: 1 }, ...(sell ? [{ ...sell, side: -1 }] : [])]);
      if (found.liquid) return found;
      closest ??= found;
    }
  }
  return closest;
}
