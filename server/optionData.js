// Listed option contracts from Alpaca: open interest from the contracts list, quotes and
// greeks from the option chain. Read-only: nothing here can place an order.
import { etCloseTime, pickContracts, structureRisk } from "@gmb/core";
import { HttpError, alpacaHeaders, fetchJson } from "./marketData.js";

const DATA = "https://data.alpaca.markets";
const MAX_EXPIRIES = 4; // expiries tried before settling for the most liquid one seen
const day = (unix) => new Date(unix * 1000).toISOString().slice(0, 10);

const get = (base, path, params) => {
  const url = new URL(path, base);
  url.search = new URLSearchParams(params);
  return fetchJson(url, { headers: alpacaHeaders() });
};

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
 * out where every leg is liquid. If none of the nearest expiries passes, returns the closest
 * to passing with `liquid: false` and each leg's problems.
 */
export async function getOptionContracts({ symbol, direction, options, now = Math.floor(Date.now() / 1000) }) {
  const feed = process.env.ALPACA_OPTIONS_FEED === "opra" ? "opra" : "indicative";
  const type = direction === "short" ? "put" : "call";
  const last = await get(DATA, `/v2/stocks/${symbol}/trades/latest`, { feed: process.env.ALPACA_FEED || "iex" });
  const S = last?.trade?.p;
  if (!(S > 0)) throw new HttpError(404, `No recent price for ${symbol}`);

  // Long-dated expiries are listed months apart, so look further past the target for those
  const from = now + options.dte * 86400;
  const strikes = { strike_price_gte: (S * 0.75).toFixed(2), strike_price_lte: (S * 1.25).toFixed(2) };
  const listed = await pages(
    (page) => get(process.env.ALPACA_TRADING_BASE || "https://paper-api.alpaca.markets", "/v2/options/contracts", {
      underlying_symbols: symbol, status: "active", type, limit: "10000", ...strikes,
      expiration_date_gte: day(from), expiration_date_lte: day(from + (options.dte > 60 ? 190 : 35) * 86400), ...page,
    }),
    (body) => body.option_contracts || []
  );

  // Standard contracts only: after splits and mergers, adjusted ones cover odd share amounts
  const byExpiry = new Map();
  for (const c of listed) {
    if (!c.tradable || Number(c.size) !== 100 || c.root_symbol !== symbol) continue;
    if (!byExpiry.has(c.expiration_date)) byExpiry.set(c.expiration_date, new Map());
    byExpiry.get(c.expiration_date).set(c.symbol, c);
  }
  const expiries = [...byExpiry.keys()].sort().slice(0, MAX_EXPIRIES);
  if (!expiries.length) throw new HttpError(404, `No listed ${symbol} ${type}s expire about ${options.dte} days from now`);

  let best = null;
  for (const date of expiries) {
    const [y, m, d] = date.split("-").map(Number);
    const expiry = etCloseTime(y, m - 1, d);
    const contracts = byExpiry.get(date);
    const chain = await pages(
      (page) => get(DATA, `/v1beta1/options/snapshots/${symbol}`, { feed, type, expiration_date: date, limit: "1000", ...strikes, ...page }),
      (body) => Object.entries(body.snapshots || {})
    );
    const rows = chain.filter(([id]) => contracts.has(id)).map(([id, s]) => {
      const c = contracts.get(id);
      return {
        symbol: id, type, strike: Number(c.strike_price), openInterest: Number(c.open_interest) || 0,
        bid: s.latestQuote?.bp ?? 0, ask: s.latestQuote?.ap ?? 0, quoteTime: s.latestQuote?.t ?? null,
        delta: s.greeks?.delta, iv: s.impliedVolatility, volume: s.dailyBar?.v ?? null,
      };
    });
    const found = pickContracts(rows, { S, T: (expiry - now) / (365 * 86400), direction, options });
    if (!found) continue;
    const weakest = (f) => Math.min(...f.legs.map((l) => l.openInterest));
    const problems = (f) => f.legs.reduce((n, l) => n + l.problems.length, 0);
    if (!best || problems(found) < problems(best) || (problems(found) === problems(best) && weakest(found) > weakest(best))) best = { ...found, expiry };
    if (found.liquid) break;
  }
  if (!best) throw new HttpError(404, `No ${symbol} contracts with live prices match these settings`);

  // Pay the ask on the bought leg, receive the bid on the sold one
  const premium = best.legs.reduce((sum, l) => sum + (l.side > 0 ? l.ask : -l.bid), 0);
  const width = best.legs.length > 1 ? Math.abs(best.legs[1].strike - best.legs[0].strike) : null;
  const fees = options.feePerContract * best.legs.length;
  const priced = best.legs.every((l) => l.bid > 0 && l.ask > 0) && premium > 0 && (width == null || premium < width);
  return {
    underlying: S, feed, expiry: best.expiry, dte: Math.round((best.expiry - now) / 86400), liquid: best.liquid && priced, legs: best.legs,
    premium: priced ? premium : null,
    ...(priced && { perContract: premium * 100 + fees, ...structureRisk({ ...best, width }, premium, fees * 2) }),
  };
}
