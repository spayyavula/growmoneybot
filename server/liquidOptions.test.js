// Liquid-only options: the underlying list, contract checks, and the Alpaca contract lookup.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  LIQUID_OPTIONS, QUICK_SYMBOLS, hasLiquidOptions, optionsProblem, checkLeg, normalizeOptions, runBacktest, defaultStrategy, buildGuidedStrategy,
} from "../packages/core/src/index.js";
import { getOptionContracts } from "./optionData.js";

test("only liquid US stocks and ETFs can trade as options", () => {
  const all = [...LIQUID_OPTIONS.etfs, ...LIQUID_OPTIONS.stocks];
  assert.equal(new Set(all).size, all.length);
  for (const s of QUICK_SYMBOLS.stocks) assert.ok(hasLiquidOptions(s), s);
  assert.equal(optionsProblem({ market: "stocks", symbol: "spy" }), null);
  assert.equal(optionsProblem({ market: "csv", symbol: "MY-DATA" }), null);
  assert.match(optionsProblem({ market: "stocks", symbol: "ZZZZ" }), /ZZZZ isn't one of them/);
  assert.match(optionsProblem({ market: "crypto", symbol: "BTCUSDT" }), /US stocks and ETFs/);

  const bars = Array.from({ length: 60 }, (_, i) => ({ time: 1767589200 + i * 86400, open: 100, high: 101, low: 99, close: 100, volume: 1 }));
  const s = { ...defaultStrategy(), market: "stocks", symbol: "ZZZZ", instrument: "options" };
  assert.throws(() => runBacktest(bars, s), /limited to the/);
  assert.ok(runBacktest(bars, { ...s, instrument: undefined })); // shares still work for any symbol

  const g = buildGuidedStrategy({ market: "stocks", symbol: "ZZZZ", instrument: "options", style: "trend", capital: 5000 });
  assert.equal(g.strategy.instrument, undefined);
  assert.ok(g.strategy.risk.stopLossPct > 0); // the share version keeps its stop loss
  assert.match(g.warnings.join(" "), /uses shares instead/);
});

test("a contract needs open interest and a narrow two-sided quote", () => {
  assert.deepEqual(checkLeg({ bid: 5, ask: 5.1, openInterest: 100 }), []);
  assert.deepEqual(checkLeg({ bid: 0.1, ask: 0.15, openInterest: 900 }), []); // cheap option, 5 cents wide
  assert.match(checkLeg({ bid: 5, ask: 5.1, openInterest: 99 })[0], /99 contracts open/);
  assert.match(checkLeg({ bid: 4, ask: 5, openInterest: 900 })[0], /bid-ask gap is 22%/);
  assert.match(checkLeg({ bid: 0, ask: 0.05, openInterest: 900 })[0], /two-sided/);
});

// A small fake Alpaca: $1 strikes around $100, two expiries; `oi` sets each expiry's open interest
const NOW = Date.UTC(2027, 0, 4, 15) / 1000;
function fakeAlpaca(t, { oi, quote = (mid) => ({ bp: mid - 0.02, ap: mid + 0.02, t: "2027-01-04T15:00:00Z" }) }) {
  const calls = [];
  const id = (date, type, k) => `SPY${date.slice(2).replaceAll("-", "")}${type === "call" ? "C" : "P"}${String(k * 1000).padStart(8, "0")}`;
  const strikes = Array.from({ length: 21 }, (_, i) => 90 + i);
  t.mock.method(globalThis, "fetch", async (input) => {
    const url = new URL(input);
    calls.push(url);
    const q = url.searchParams, type = q.get("type");
    let body;
    if (url.pathname.endsWith("/trades/latest")) body = { trade: { p: 100 } };
    else if (url.pathname === "/v2/options/contracts") {
      const option_contracts = Object.entries(oi).flatMap(([date, n]) => strikes.map((k) => ({
        symbol: id(date, type, k), root_symbol: "SPY", size: "100", tradable: true, expiration_date: date, strike_price: String(k), open_interest: n == null ? null : String(n),
      })));
      option_contracts.push({ ...option_contracts[10], symbol: "ADJUSTED", root_symbol: "SPY1" });
      // Two pages, to check paging
      const half = Math.ceil(option_contracts.length / 2);
      body = q.get("page_token") ? { option_contracts: option_contracts.slice(half), page_token: null } : { option_contracts: option_contracts.slice(0, half), page_token: "p2" };
    } else {
      const date = q.get("expiration_date");
      body = { next_page_token: null, snapshots: Object.fromEntries(strikes.map((k) => {
        const delta = type === "call" ? 0.5 - (k - 100) * 0.05 : -0.5 - (k - 100) * 0.05;
        return [id(date, type, k), { latestQuote: quote(Math.max(0.1, Math.abs(delta) * 6)), greeks: { delta }, impliedVolatility: 0.2 }];
      })) };
    }
    return new Response(JSON.stringify(body), { status: 200 });
  });
  Object.assign(process.env, { ALPACA_API_KEY: "test", ALPACA_API_SECRET: "test" });
  return calls;
}
const find = (direction, options = {}) => getOptionContracts({ symbol: "SPY", direction, options: normalizeOptions(options), now: NOW });

test("finds the spread's listed contracts and skips a thin expiry", async (t) => {
  fakeAlpaca(t, { oi: { "2027-02-05": 3, "2027-02-19": 2500 } });
  const r = await find("long", { structure: "spread", spreadWidth: 2 });
  assert.equal(new Date(r.expiry * 1000).toISOString(), "2027-02-19T21:00:00.000Z");
  assert.equal(r.liquid, true);
  assert.deepEqual(r.legs.map((l) => [l.type, l.strike, l.side, l.openInterest]), [["call", 100, 1, 2500], ["call", 102, -1, 2500]]);
  const debit = (3 + 0.02) - (2.4 - 0.02); // ask of the bought leg minus bid of the sold one
  assert.ok(Math.abs(r.premium - debit) < 1e-9);
  assert.ok(Math.abs(r.maxLoss - (debit * 100 + 2.6)) < 1e-6);
  assert.ok(Math.abs(r.maxLoss + r.maxProfit - 200) < 1e-6);
});

test("short strategies get puts, with the sold strike below", async (t) => {
  const calls = fakeAlpaca(t, { oi: { "2027-02-05": 500 } });
  const r = await find("short", { structure: "spread", spreadWidth: 3 });
  assert.deepEqual(r.legs.map((l) => [l.type, l.strike]), [["put", 100], ["put", 97]]);
  assert.equal(calls.find((u) => u.pathname === "/v2/options/contracts").searchParams.get("expiration_date_gte"), "2027-02-03");
  assert.ok(calls.every((u) => !/orders/.test(u.pathname)));
});

test("says what fails when nothing is liquid, and never prices a missing quote", async (t) => {
  fakeAlpaca(t, { oi: { "2027-02-05": null, "2027-02-12": 40 } });
  const thin = await find("long", { structure: "single" });
  assert.equal(thin.liquid, false);
  assert.match(thin.legs[0].problems[0], /only 40 contracts open/); // the more liquid of the two
  assert.ok(thin.premium > 0);

  t.mock.restoreAll();
  fakeAlpaca(t, { oi: { "2027-02-05": 900 }, quote: () => ({ bp: 0, ap: 0 }) });
  const dead = await find("long", { structure: "single" });
  assert.deepEqual([dead.liquid, dead.premium, dead.perContract], [false, null, undefined]);

  t.mock.restoreAll();
  fakeAlpaca(t, { oi: {} });
  await assert.rejects(find("long"), { status: 404 });
});
