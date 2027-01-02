// Listed option contracts from Alpaca: open interest from the contracts list, quotes and
// greeks from the option chain. Read-only: nothing here can place an order.
import { CONTRACT_LIMITS, etCloseTime, pickContracts, structureRisk } from "@gmb/core";
import { HttpError, alpacaHeaders, fetchJson } from "./marketData.js";

const DATA = "https://data.alpaca.markets";
const BATCH = 4; // expiries loaded at once
const MAX_EXPIRIES = 12;
const BUDGET_MS = 8000; // for the whole lookup: Netlify can stop a function after 10 seconds
const day = (unix) => new Date(unix * 1000).toISOString().slice(0, 10);

async function pages(load, pick, maxPages = 3) {
  const out = [];
  let token;
  for (let i = 0; i < maxPages; i++) {
    const body = await load(token ? { page_token: token } : {});
    out.push(...pick(body));
    token = body.next_page_token || body.page_token;
    if (!token) break;
  }
  return out;
}

/**
 * The contracts a strategy would open now, from the first listed expiry at least `dte` days
 * out with a liquid match. If none passes, returns the closest to passing with `liquid: false`
 * and each leg's problems.
 */
export async function getOptionContracts({ symbol, direction, options, now = Math.floor(Date.now() / 1000), budgetMs = BUDGET_MS }) {
  const feed = process.env.ALPACA_OPTIONS_FEED === "opra" ? "opra" : "indicative";
  const type = direction === "short" ? "put" : "call";
  const headers = alpacaHeaders();
  const deadline = Date.now() + budgetMs;
  const get = (base, path, params) => {
    const url = new URL(path, base);
    url.search = new URLSearchParams(params);
    return fetchJson(url, { headers }, Math.max(1, deadline - Date.now()));
  };

  // Long-dated expiries are listed months apart, so look further past the target for those
  const from = now + options.dte * 86400;
  const [last, listed] = await Promise.all([
    get(DATA, `/v2/stocks/${symbol}/trades/latest`, { feed: process.env.ALPACA_FEED || "iex" }),
    pages(
      (page) => get(process.env.ALPACA_TRADING_BASE || "https://paper-api.alpaca.markets", "/v2/options/contracts", {
        underlying_symbols: symbol, status: "active", type, limit: "10000",
        expiration_date_gte: day(from), expiration_date_lte: day(from + (options.dte > 60 ? 190 : 35) * 86400), ...page,
      }),
      (body) => body.option_contracts || []
    ),
  ]);
  const S = last?.trade?.p;
  if (!(S > 0)) throw new HttpError(404, `No recent price for ${symbol}`);

  // Standard contracts only: after splits and mergers, adjusted ones cover odd share amounts
  const byExpiry = new Map();
  for (const c of listed) {
    if (!c.tradable || Number(c.size) !== 100 || c.root_symbol !== symbol) continue;
    if (!byExpiry.has(c.expiration_date)) byExpiry.set(c.expiration_date, new Map());
    byExpiry.get(c.expiration_date).set(c.symbol, c);
  }
  const expiries = [...byExpiry.keys()].sort().slice(0, MAX_EXPIRIES);
  if (!expiries.length) throw new HttpError(404, `No listed ${symbol} ${type}s expire about ${options.dte} days from now`);

  const findIn = async (date) => {
    const [y, m, d] = date.split("-").map(Number);
    const expiry = etCloseTime(y, m - 1, d);
    const contracts = byExpiry.get(date);
    const chain = await pages(
      (page) => get(DATA, `/v1beta1/options/snapshots/${symbol}`, { feed, type, expiration_date: date, limit: "1000", ...page }),
      (body) => Object.entries(body.snapshots || {})
    );
    const rows = chain.filter(([id]) => contracts.has(id)).map(([id, s]) => {
      const c = contracts.get(id);
      const quoted = Date.parse(s.latestQuote?.t) / 1000;
      return {
        symbol: id, type, strike: Number(c.strike_price), openInterest: Number(c.open_interest) || 0,
        bid: s.latestQuote?.bp ?? 0, ask: s.latestQuote?.ap ?? 0,
        quoteTime: Number.isFinite(quoted) ? Math.floor(quoted) : null, quoteAge: Number.isFinite(quoted) ? now - quoted : Infinity,
        delta: s.greeks?.delta, iv: s.impliedVolatility, volume: s.dailyBar?.v ?? null,
      };
    });
    const found = pickContracts(rows, { S, T: (expiry - now) / (365 * 86400), direction, options });
    return found && { ...found, expiry };
  };

  const weakest = (f) => Math.min(...f.legs.map((l) => l.openInterest));
  const problems = (f) => f.legs.reduce((n, l) => n + l.problems.length, f.premium == null ? 1 : 0);
  let best = null;
  for (let i = 0; i < expiries.length && !best?.liquid; i += BATCH) {
    const results = await Promise.allSettled(expiries.slice(i, i + BATCH).map(findIn));
    for (const r of results) {
      const f = r.value;
      if (!f) continue;
      if (f.liquid) { best = f; break; } // expiries are in date order, so this is the earliest
      if (!best || problems(f) < problems(best) || (problems(f) === problems(best) && weakest(f) > weakest(best))) best = f;
    }
    // Provider trouble or out of time: use what was found, or report the failure
    const failed = results.find((r) => r.status === "rejected");
    if (failed) {
      if (!best) throw failed.reason;
      break;
    }
  }
  if (!best) throw new HttpError(404, `No ${symbol} contracts with live prices match these settings`);

  const { premium, width } = best;
  const fees = options.feePerContract * best.legs.length;
  const quoteTime = best.legs.some((l) => l.quoteTime == null) ? null : Math.min(...best.legs.map((l) => l.quoteTime));
  return {
    underlying: S, feed, expiry: best.expiry, dte: Math.round((best.expiry - now) / 86400), liquid: best.liquid,
    quoteTime, current: quoteTime != null && now - quoteTime <= CONTRACT_LIMITS.currentQuoteMinutes * 60,
    legs: best.legs.map(({ quoteAge, ...l }) => l), premium,
    ...(premium != null && { perContract: premium * 100 + fees, ...structureRisk({ type, legs: best.legs, width }, premium, fees * 2) }),
  };
}
