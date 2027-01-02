// Pine Script course: every example runs, every solution passes and every starter needs work.
import { test } from "node:test";
import assert from "node:assert/strict";
import { PINE_COURSE, PINE_LESSONS, practiceCandles, checkPineTask } from "../packages/core/src/index.js";
import { runPine } from "../apps/web/src/engine/pineRunner.js";

const candles = practiceCandles();
const run = (code) => runPine(code, candles);
const lesson = (id) => PINE_LESSONS.find((l) => l.id === id);
const check = async (id, code) => {
  const { task } = lesson(id);
  return checkPineTask(task, code, await run(code), await run(task.solution));
};

test("lessons are complete and belong to a part", () => {
  assert.equal(new Set(PINE_LESSONS.map((l) => l.id)).size, PINE_LESSONS.length);
  for (const l of PINE_LESSONS) {
    assert.ok(PINE_COURSE.some((p) => p.id === l.part), l.id);
    assert.ok(l.title && l.goal && l.body.length && l.task.text && l.task.hint, l.id);
  }
});

for (const l of PINE_LESSONS) {
  test(`lesson "${l.id}": examples run, solution passes, starter doesn't`, async () => {
    for (const b of l.body.filter((x) => x.run)) {
      const r = await run(b.code);
      assert.ok(r.lines.some((x) => x.data.length) || r.markers.length, "example draws something");
      if (r.strategy) assert.ok(r.strategy.trades.length > 0, "example trades");
    }
    const solved = await check(l.id, l.task.solution);
    assert.equal(solved.pass, true, solved.message);
    assert.equal((await check(l.id, l.task.starter)).pass, false);
  });
}

test("answers written differently still pass", async () => {
  const change = await check("bars-and-history", `//@version=6\nindicator("x")\nplot(ta.change(close))`);
  assert.equal(change.pass, true, change.message);
  const streak = await check("if-and-var", `//@version=6\nindicator("x")\nvar int s = 0\ns := close > close[1] ? s + 1 : 0\nplot(s)`);
  assert.equal(streak.pass, true, streak.message);
});

test("near misses fail with a useful message", async () => {
  const { solution } = lesson("stops-and-targets").task;
  assert.match((await check("stops-and-targets", solution.replace("0.95", "0.97"))).message, /trades don't open and close/);
  // Leaving out either side of the exit must not pass
  assert.equal((await check("stops-and-targets", solution.replace(/\n\s+limit=.*\)/, ")").replace("0.95,", "0.95"))).pass, false);
  assert.equal((await check("stops-and-targets", solution.replace(/\n\s+stop=.*/, ""))).pass, false);
  assert.match((await check("honest-backtests", lesson("honest-backtests").task.starter)).message, /size or costs/);
  // A required call mentioned only in a comment doesn't count
  const fixed = `//@version=6\nindicator("x", overlay=true)\n// input.int(30)\nplot(ta.sma(close, 30))`;
  assert.match((await check("variables-and-inputs", fixed)).message, /still fixed/);
  assert.match((await check("rsi-pane", lesson("rsi-pane").task.starter)).message, /doesn't draw anything/);
});

test("markers show when a condition has no value on the first bars", async () => {
  const r = await run(`//@version=6\nindicator("x", overlay=true)\nplotshape(close > ta.sma(close, 20), "Above")`);
  assert.ok(r.markers.length > 0);
  assert.equal(r.lines.length, 0);
});
