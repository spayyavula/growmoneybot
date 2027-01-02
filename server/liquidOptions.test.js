// Liquid-only options: the underlying list, contract checks, and the Alpaca contract lookup.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  LIQUID_OPTIONS, QUICK_SYMBOLS, hasLiquidOptions, optionsProblem, checkLeg, normalizeOptions, pickContracts, runBacktest, defaultStrategy, buildGuidedStrategy,
} from "../packages/core/src/index.js";
import { getOptionContracts } from "./optionData.js";
import Strategy from "./models/Strategy.js";
import { signToken } from "./auth.js";
import app from "./app.js";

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
function fakeAlpaca(t, { oi, quote = (mid) => ({ bp: mid - 0.02, ap: mid + 0.02, t: "2027-01-04T14:59:00Z" }), delay = () => 0 }) {
  const calls = [];
  const id = (date, type, k) => `SPY${date.slice(2).replaceAll("-", "")}${type === "call" ? "C" : "P"}${String(k * 1000).padStart(8, "0")}`;
  const strikes = Array.from({ length: 21 }, (_, i) => 90 + i);
  t.mock.method(globalThis, "fetch", async (input, { signal } = {}) => {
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
      const ms = delay(date);
      if (ms) await new Promise((ok, no) => { const timer = setTimeout(ok, ms); signal?.addEventListener("abort", () => { clearTimeout(timer); no(signal.reason); }); });
      body = { next_page_token: null, snapshots: Object.fromEntries(strikes.map((k) => {
        const delta = type === "call" ? 0.5 - (k - 100) * 0.05 : -0.5 - (k - 100) * 0.05;
        return [id(date, type, k), { latestQuote: quote(Math.max(0.1, Math.abs(delta) * 6), date, k), greeks: { delta }, impliedVolatility: 0.2 }];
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

test("old quotes: after hours they're labeled, and after days they fail", async (t) => {
  const at = (iso) => ({ oi: { "2027-02-05": 900 }, quote: (mid) => ({ bp: mid - 0.02, ap: mid + 0.02, t: iso }) });
  fakeAlpaca(t, at("2027-01-04T14:59:00Z"));
  assert.equal((await find("long")).current, true);

  t.mock.restoreAll();
  fakeAlpaca(t, at("2026-12-31T21:00:00Z")); // last close before the New Year weekend
  const weekend = await find("long");
  assert.deepEqual([weekend.liquid, weekend.current, weekend.quoteTime], [true, false, Date.UTC(2026, 11, 31, 21) / 1000]);

  t.mock.restoreAll();
  fakeAlpaca(t, at("2026-12-28T21:00:00Z"));
  const old = await find("long");
  assert.equal(old.liquid, false);
  assert.match(old.legs[0].problems[0], /6 days old/);
});

test("tries nearby contracts when the closest aren't liquid", () => {
  const row = (strike, delta, openInterest) => ({ symbol: `C${strike}`, type: "call", strike, delta, bid: 10 - (strike - 100) * 0.5, ask: 10.05 - (strike - 100) * 0.5, openInterest, quoteAge: 0 });
  const ctx = { S: 100, T: 0.1, direction: "long", options: normalizeOptions({ structure: "spread", spreadWidth: 2, delta: 0.5 }) };
  const strikes = (r) => r.legs.map((l) => l.strike);
  const near = pickContracts([row(100, 0.5, 5), row(101, 0.45, 800), row(102, 0.4, 5), row(103, 0.35, 800)], ctx);
  assert.deepEqual([near.liquid, strikes(near)], [true, [101, 103]]);
  // Too far from the target delta: report the closest match's problems instead
  const far = pickContracts([row(100, 0.5, 5), row(102, 0.4, 800), row(104, 0.3, 800)], ctx);
  assert.deepEqual([far.liquid, strikes(far)], [false, [100, 102]]);
});

test("keeps looking past thin expiries and unusable spread prices", async (t) => {
  const thin = Object.fromEntries(["2027-02-03", "2027-02-04", "2027-02-05", "2027-02-08"].map((d) => [d, 3]));
  fakeAlpaca(t, { oi: { ...thin, "2027-02-10": 900, "2027-02-12": 900 } });
  assert.equal(new Date((await find("long")).expiry * 1000).toISOString().slice(0, 10), "2027-02-10");

  t.mock.restoreAll();
  // On the first expiry every strike costs the same, and sells for more than it costs to buy the next one
  fakeAlpaca(t, { oi: { "2027-02-05": 900, "2027-02-12": 900 }, quote: (mid, date, k) => (date === "2027-02-05"
    ? { bp: k, ap: k + 0.5, t: "2027-01-04T14:59:00Z" } : { bp: mid - 0.02, ap: mid + 0.02, t: "2027-01-04T14:59:00Z" }) });
  const r = await find("long");
  assert.deepEqual([r.liquid, new Date(r.expiry * 1000).toISOString().slice(0, 10)], [true, "2027-02-12"]);
});

test("the whole lookup stops at its time limit, keeping what it found", async (t) => {
  const look = (delay) => {
    t.mock.restoreAll();
    fakeAlpaca(t, { oi: { "2027-02-05": 3, "2027-02-12": 900 }, delay });
    return getOptionContracts({ symbol: "SPY", direction: "long", options: normalizeOptions({}), now: NOW, budgetMs: 150 });
  };
  const partial = await look((date) => (date === "2027-02-12" ? 5000 : 0));
  assert.equal(partial.liquid, false); // the thin expiry that did answer
  await assert.rejects(look(() => 5000), { name: "TimeoutError" });
});

test("saving checks the whole strategy, not just the fields sent", async (t) => {
  process.env.JWT_SECRET = "x".repeat(40);
  const before = globalThis.__mongoose.conn;
  globalThis.__mongoose.conn = {}; // no database: the model's methods are mocked below
  const id = "65a000000000000000000001";
  let saved = { _id: id, instrument: "options", market: "stocks", symbol: "SPY" };
  t.mock.method(Strategy, "countDocuments", async () => 0);
  t.mock.method(Strategy.prototype, "save", async function () { return this; });
  t.mock.method(Strategy, "findOne", () => ({ select: () => ({ lean: async () => saved }) }));
  const write = t.mock.method(Strategy, "findOneAndUpdate", async () => saved);
  const server = app.listen(0);
  t.after(() => { server.close(); globalThis.__mongoose.conn = before; });
  await new Promise((ok) => server.once("listening", ok));
  const send = async (method, path, body) => (await fetch(`http://localhost:${server.address().port}/api/strategies${path}`, {
    method, body: JSON.stringify(body), headers: { "Content-Type": "application/json", Authorization: `Bearer ${signToken(id)}` },
  })).status;

  assert.equal(await send("POST", "", { name: "a", instrument: "options" }), 400); // market and symbol default to crypto
  assert.equal(await send("POST", "", { name: "a", instrument: "options", market: "stocks", symbol: "SPY" }), 201);
  assert.equal(await send("PUT", `/${id}`, { symbol: "ZZZZ" }), 400);
  assert.equal(await send("PUT", `/${id}`, { market: "crypto" }), 400);
  assert.equal(write.mock.callCount(), 0);
  assert.equal(await send("PUT", `/${id}`, { symbol: "QQQ" }), 200);
  assert.equal(await send("PUT", `/${id}`, { market: "crypto", symbol: "BTCUSDT", instrument: "shares" }), 200);
  saved = { _id: id, market: "stocks", symbol: "ZZZZ" };
  assert.equal(await send("PUT", `/${id}`, { instrument: "options" }), 400);
  assert.equal(await send("PUT", `/${id}`, { name: "b" }), 200);
});
