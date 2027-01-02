// ---------------------------------------------------------------------------
// Pine Script course: lesson text, exercises, practice data and the answer checker.
// Plain data and pure functions, so any client (and the server) can use them.
//
// Body blocks:  { p } paragraph · { list } bullets · { code, run? } snippet · { note } callout
// Text may use `backticks` for inline code. Snippets with run: true are complete scripts.
// Task:         { text, starter, solution, hint, must? }
//   The learner's script passes when it draws the same values / makes the same trades as
//   `solution`, however it's written. `must` adds checks output alone can't show.
// ---------------------------------------------------------------------------

const EMA_STRATEGY = (settings = "") => `//@version=6
strategy("EMA crossover", overlay=true, initial_capital=10000,
     default_qty_type=strategy.percent_of_equity, default_qty_value=50${settings})

fast = ta.ema(close, 9)
slow = ta.ema(close, 21)
buySignal = ta.crossover(fast, slow)
sellSignal = ta.crossunder(fast, slow)

plot(fast, "Fast EMA", color=color.orange)
plot(slow, "Slow EMA", color=color.blue)
`;

export const PINE_COURSE = [
  { id: "basics", title: "Basics", text: "How a script reads a chart." },
  { id: "indicators", title: "Build indicators", text: "Signals, memory and your own functions." },
  { id: "strategies", title: "Build strategies", text: "Trades, exits, costs and alerts." },
];

export const PINE_LESSONS = [
  {
    id: "first-script", part: "basics", title: "Your first script", minutes: 4,
    goal: "Draw a line on a chart with three lines of code.",
    body: [
      { p: "Pine Script is TradingView's language for building indicators and strategies. Every script starts the same way." },
      { code: `//@version=6
indicator("My first script", overlay=true)
plot(close)`, run: true },
      { list: [
        "`//@version=6` says which version of Pine the script uses. Version 6 is the one taught here.",
        "`indicator()` names the script. `overlay=true` draws it on top of the candles instead of in a pane below.",
        "`plot()` draws a line. `close` is each bar's closing price.",
      ] },
      { p: "A bar is one candle on the chart. Pine gives you its prices as `open`, `high`, `low` and `close`, and its traded amount as `volume`." },
    ],
    task: {
      text: "The script draws the closing price. Add a second line that draws each bar's high.",
      starter: `//@version=6
indicator("Close and high", overlay=true)
plot(close, "Close", color=color.blue)
`,
      solution: `//@version=6
indicator("Close and high", overlay=true)
plot(close, "Close", color=color.blue)
plot(high, "High", color=color.orange)
`,
      hint: "Copy the `plot` line and change `close` to `high`.",
    },
  },
  {
    id: "bars-and-history", part: "basics", title: "Bars and history", minutes: 5,
    goal: "Look back at earlier bars with square brackets.",
    body: [
      { p: "Your script runs once for every bar, from the oldest to the newest. Each time it runs, `close` means the close of the bar it's on." },
      { p: "To look back, put a number in square brackets. `close[1]` is the close one bar ago, and `close[5]` is five bars ago." },
      { code: `//@version=6
indicator("Close, five bars ago", overlay=true)
plot(close, "Now", color=color.blue)
plot(close[5], "Five bars ago", color=color.gray)`, run: true },
      { p: "On the very first bar there is nothing to look back at, so `close[1]` is `na`, Pine's word for \"no value\". Any sum with `na` is also `na`, and `plot` leaves a gap there." },
      { note: "You can only look back, never ahead. That matters later: a backtest is only fair if it uses what was known at the time." },
    ],
    task: {
      text: "Plot how much the price changed since the previous bar: this close minus the last one.",
      starter: `//@version=6
indicator("Price change")
plot(close, "Change")
`,
      solution: `//@version=6
indicator("Price change")
plot(close - close[1], "Change")
`,
      hint: "The previous close is `close[1]`. Subtract it from `close` inside `plot()`.",
    },
  },
  {
    id: "variables-and-inputs", part: "basics", title: "Variables and inputs", minutes: 5,
    goal: "Name your values and make them adjustable.",
    body: [
      { p: "Use `=` to give a value a name. Names make a script easier to read and let you reuse a result." },
      { code: `//@version=6
indicator("Middle of the bar", overlay=true)
middle = (high + low) / 2
plot(middle, "Middle")`, run: true },
      { p: "An input is a variable you can change from the script's settings on TradingView, without editing code." },
      { code: `length = input.int(20, "Length", minval=1)` },
      { p: "Here 20 is the starting value, \"Length\" is the label, and `minval=1` blocks anything lower. Use `input.float()` for decimals and `input.bool()` for a checkbox." },
      { p: "`ta.sma(close, 20)` is the average close of the last 20 bars, called a simple moving average. Everything that starts with `ta.` is a built-in technical analysis function." },
    ],
    task: {
      text: "The average's length is fixed at 20. Turn it into a whole-number input that starts at 30, and use that input for the average.",
      starter: `//@version=6
indicator("Adjustable average", overlay=true)
average = ta.sma(close, 20)
plot(average, "Average")
`,
      solution: `//@version=6
indicator("Adjustable average", overlay=true)
length = input.int(30, "Length", minval=1)
average = ta.sma(close, length)
plot(average, "Average")
`,
      hint: "Add `length = input.int(30, \"Length\", minval=1)` above the average, then replace 20 with `length`.",
      must: [{ re: /\binput\s*\.\s*int\s*\(|\binput\s*\(/, hint: "The line is right, but the length is still fixed. Use `input.int()` so it can be changed from the settings." }],
    },
  },
  {
    id: "moving-averages", part: "basics", title: "Moving averages", minutes: 5,
    goal: "Compare a fast and a slow average to see the trend.",
    body: [
      { p: "A moving average smooths out noise. A short one follows price closely, and a long one shows the bigger direction. When the short one is above the long one, recent prices are higher than older ones." },
      { list: [
        "`ta.sma(source, length)` weights every bar equally.",
        "`ta.ema(source, length)` gives recent bars more weight, so it reacts faster.",
      ] },
      { code: `//@version=6
indicator("SMA and EMA", overlay=true)
plot(ta.sma(close, 20), "SMA 20", color=color.gray)
plot(ta.ema(close, 20), "EMA 20", color=color.purple)`, run: true },
      { note: "Averages always lag, because they're built from past prices. They describe the trend so far and don't predict the next bar." },
    ],
    task: {
      text: "The script draws a 9-bar EMA. Add a 21-bar EMA as a second line.",
      starter: `//@version=6
indicator("Fast and slow", overlay=true)
fast = ta.ema(close, 9)
plot(fast, "Fast EMA", color=color.orange)
`,
      solution: `//@version=6
indicator("Fast and slow", overlay=true)
fast = ta.ema(close, 9)
slow = ta.ema(close, 21)
plot(fast, "Fast EMA", color=color.orange)
plot(slow, "Slow EMA", color=color.blue)
`,
      hint: "Add `slow = ta.ema(close, 21)`, then plot `slow`.",
    },
  },
  {
    id: "conditions-and-signals", part: "indicators", title: "Conditions and signals", minutes: 6,
    goal: "Mark the bars where something happens.",
    body: [
      { p: "A condition is either `true` or `false`. Compare values with `>`, `<`, `>=`, `<=`, `==` (equal) and `!=` (not equal), and combine conditions with `and`, `or` and `not`." },
      { p: "`fast > slow` is true on every bar of an uptrend. To catch only the bar where the lines cross, use `ta.crossover(fast, slow)` for crossing above and `ta.crossunder(fast, slow)` for crossing below." },
      { p: "`plotshape()` puts a marker on every bar where its condition is true." },
      { code: `//@version=6
indicator("Above average volume", overlay=true)
busy = volume > ta.sma(volume, 20) * 1.5
plotshape(busy, "Busy bar", shape.circle, location.belowbar, color.purple)`, run: true },
      { note: "Give each `ta.` result a name before combining it with `and` or `or`. Version 6 skips the right-hand side when the left side already decides the answer, and a `ta.` function that misses bars gives wrong values." },
    ],
    task: {
      text: "The script marks bars where the fast EMA crosses above the slow one. Also mark the bars where it crosses below.",
      starter: `//@version=6
indicator("Crossover signals", overlay=true)
fast = ta.ema(close, 9)
slow = ta.ema(close, 21)
plot(fast, "Fast EMA", color=color.orange)
plot(slow, "Slow EMA", color=color.blue)

crossUp = ta.crossover(fast, slow)
plotshape(crossUp, "Cross up", shape.triangleup, location.belowbar, color.green)
`,
      solution: `//@version=6
indicator("Crossover signals", overlay=true)
fast = ta.ema(close, 9)
slow = ta.ema(close, 21)
plot(fast, "Fast EMA", color=color.orange)
plot(slow, "Slow EMA", color=color.blue)

crossUp = ta.crossover(fast, slow)
crossDown = ta.crossunder(fast, slow)
plotshape(crossUp, "Cross up", shape.triangleup, location.belowbar, color.green)
plotshape(crossDown, "Cross down", shape.triangledown, location.abovebar, color.red)
`,
      hint: "Add `crossDown = ta.crossunder(fast, slow)` and a second `plotshape()` that uses it.",
    },
  },
  {
    id: "rsi-pane", part: "indicators", title: "An RSI in its own pane", minutes: 5,
    goal: "Draw an indicator with its own scale below the chart.",
    body: [
      { p: "Some indicators don't share the price's scale. RSI runs from 0 to 100, so it belongs in its own pane. Leave out `overlay=true` and Pine puts it there." },
      { p: "RSI compares recent gains with recent losses. Many traders call it overbought above 70 and oversold below 30. Those are conventions: in a strong trend, RSI can stay beyond them for a long time." },
      { p: "`hline()` draws a fixed horizontal line to compare against. To pick between two values, write `condition ? valueIfTrue : valueIfFalse`." },
      { code: `//@version=6
indicator("Distance from average")
distance = close - ta.sma(close, 20)
plot(distance, "Distance", color=distance > 0 ? color.green : color.red)
hline(0, "Zero")`, run: true },
    ],
    task: {
      text: "Plot a 14-bar RSI of the close, and add horizontal lines at 70 and 30.",
      starter: `//@version=6
indicator("My RSI")
rsi = ta.rsi(close, 14)
`,
      solution: `//@version=6
indicator("My RSI")
rsi = ta.rsi(close, 14)
plot(rsi, "RSI", color=color.purple)
hline(70, "Overbought")
hline(30, "Oversold")
`,
      hint: "You need `plot(rsi)` and two `hline()` calls, one for each level.",
    },
  },
  {
    id: "if-and-var", part: "indicators", title: "Decisions and memory", minutes: 7,
    goal: "Use if, and keep a value from one bar to the next.",
    body: [
      { p: "Code under an `if` runs only when its condition is true. Indent it by four spaces, because the indent is how Pine knows what belongs to the `if`." },
      { p: "Normally a variable starts fresh on every bar. Put `var` in front and it's set once, on the first bar, and then keeps its value. Use `:=` to change a variable that already exists." },
      { code: `//@version=6
indicator("Green bars so far")
var int greenBars = 0
if close > open
    greenBars := greenBars + 1
plot(greenBars, "Green bars")`, run: true },
      { list: [
        "`=` creates a variable. `:=` updates it.",
        "Without `var`, this count would go back to 0 on every bar.",
        "`else` runs when the condition is false.",
      ] },
    ],
    task: {
      text: "Count how many bars in a row closed higher than the bar before. The script counts up correctly but never starts over. Set the streak back to 0 when a bar doesn't close higher.",
      starter: `//@version=6
indicator("Winning streak")
var int streak = 0
if close > close[1]
    streak := streak + 1
plot(streak, "Streak")
`,
      solution: `//@version=6
indicator("Winning streak")
var int streak = 0
if close > close[1]
    streak := streak + 1
else
    streak := 0
plot(streak, "Streak")
`,
      hint: "Add an `else` line with no indent, then `streak := 0` indented below it.",
    },
  },
  {
    id: "functions", part: "indicators", title: "Your own functions", minutes: 6,
    goal: "Write a calculation once and use it anywhere.",
    body: [
      { p: "When you need the same calculation more than once, turn it into a function. Write its name, its inputs in brackets, then `=>`. The last line is the result." },
      { code: `//@version=6
indicator("Bar size")
barSize(top, bottom) =>
    size = top - bottom
    size / bottom * 100
plot(barSize(high, low), "High to low %", color=color.orange)
plot(barSize(math.max(open, close), math.min(open, close)), "Open to close %", color=color.blue)`, run: true },
      { p: "Percentages are often more useful than prices, because they let you compare a $5 stock with a $500 one." },
      { note: "Define functions at the left edge of the script, not inside an `if`." },
    ],
    task: {
      text: "Write a function `pctAbove(a, b)` that returns how far `a` is above `b`, in percent. Use it to plot how far the close is above its 50-bar SMA.",
      starter: `//@version=6
indicator("Percent above average")
average = ta.sma(close, 50)

// Write pctAbove(a, b) here

plot(close - average, "% above average")
`,
      solution: `//@version=6
indicator("Percent above average")
average = ta.sma(close, 50)

pctAbove(a, b) =>
    (a - b) / b * 100

plot(pctAbove(close, average), "% above average")
`,
      hint: "The percent difference is `(a - b) / b * 100`. Then plot `pctAbove(close, average)`.",
      must: [{ re: /\bpctAbove\s*\([^)]*\)\s*=>/, hint: "The values are right. Now move the calculation into a function named `pctAbove(a, b) =>`." }],
    },
  },
  {
    id: "first-strategy", part: "strategies", title: "Your first strategy", minutes: 8,
    goal: "Turn signals into simulated trades.",
    body: [
      { p: "Swap `indicator()` for `strategy()` and the script can place simulated trades. TradingView then shows how those trades would have done on past prices." },
      { code: `//@version=6
strategy("Price above average", overlay=true, initial_capital=10000,
     default_qty_type=strategy.percent_of_equity, default_qty_value=50)
average = ta.sma(close, 50)
if ta.crossover(close, average)
    strategy.entry("Long", strategy.long)
if ta.crossunder(close, average)
    strategy.close("Long")
plot(average, "Average")`, run: true },
      { list: [
        "`strategy.entry(\"Long\", strategy.long)` buys. \"Long\" is a name you choose for the position.",
        "`strategy.close(\"Long\")` sells the position with that name.",
        "`default_qty_type` and `default_qty_value` set the size. Here each trade uses 50% of the account.",
      ] },
      { p: "A strategy checks its rules when a bar closes, and the order fills at the next bar's open. That's realistic: you can't act on a closing price before you've seen it." },
      { note: "Backtests are hypothetical. Good past results don't mean a strategy will make money." },
    ],
    task: {
      text: "This strategy buys when the fast EMA crosses above the slow one, but it never sells. Close the position when `sellSignal` is true.",
      starter: `${EMA_STRATEGY()}
if buySignal
    strategy.entry("Long", strategy.long)
`,
      solution: `${EMA_STRATEGY()}
if buySignal
    strategy.entry("Long", strategy.long)
if sellSignal
    strategy.close("Long")
`,
      hint: "Add `if sellSignal` and, indented below it, `strategy.close(\"Long\")`. The name must match the entry's.",
    },
  },
  {
    id: "stops-and-targets", part: "strategies", title: "Stops and targets", minutes: 7,
    goal: "Limit the loss on each trade and take profits.",
    body: [
      { p: "A stop loss sells when price falls to a level you set. A take profit sells when it rises to one. `strategy.exit()` places both, and whichever is hit first closes the trade." },
      { code: `if strategy.position_size > 0
    strategy.exit("Exit", "Long",
         stop=strategy.position_avg_price * 0.97,
         limit=strategy.position_avg_price * 1.06)` },
      { list: [
        "`strategy.position_size` is above 0 while you hold a long position.",
        "`strategy.position_avg_price` is the price you paid.",
        "`stop` and `limit` are prices. Multiplying by 0.97 means 3% below your entry, and by 1.06 means 6% above.",
      ] },
      { p: "With a 3% stop and a 6% target, you risk 1 to make 2. Before costs, you'd need to win just over one trade in three to come out ahead." },
      { note: "A stop isn't a guarantee. If price gaps past it, the order fills at the next available price, which can be worse." },
    ],
    task: {
      text: "Add a stop loss 5% below the entry price and a take profit 10% above it. Keep the existing sell signal.",
      starter: `${EMA_STRATEGY()}
if buySignal
    strategy.entry("Long", strategy.long)
if sellSignal
    strategy.close("Long")
`,
      solution: `${EMA_STRATEGY()}
if buySignal
    strategy.entry("Long", strategy.long)
if sellSignal
    strategy.close("Long")

if strategy.position_size > 0
    strategy.exit("Stop or target", "Long",
         stop=strategy.position_avg_price * 0.95,
         limit=strategy.position_avg_price * 1.10)
`,
      hint: "Use the example above with 0.95 for the stop and 1.10 for the limit.",
    },
  },
  {
    id: "honest-backtests", part: "strategies", title: "Costs and honest backtests", minutes: 8,
    goal: "Spot the mistakes that make a strategy look better than it is.",
    body: [
      { p: "A backtest can look great and still fail with real money. These are the usual reasons." },
      { list: [
        "No costs. Every trade pays fees and a slightly worse price than the chart shows, known as slippage. The more often you trade, the more this matters.",
        "Too few trades. Ten trades can look good by luck alone.",
        "Overfitting. If you try 200 settings and keep the best one, you've probably matched old noise. Test your choice on dates or symbols you didn't tune on.",
        "Peeking ahead. The script uses data nobody had at that moment.",
      ] },
      { p: "Peeking often happens when a script reads a longer timeframe. This is the safe way to get yesterday's daily close on an hourly chart:" },
      { code: `dailyClose = request.security(syminfo.tickerid, "1D", close[1], lookahead=barmerge.lookahead_on)` },
      { p: "The `[1]` and `lookahead_on` only work as a pair. With `lookahead_on` but no `[1]`, old bars see the day's close before the day is over, and the results are fiction." },
      { p: "Live bars have a similar trap. Until a bar closes, `close` keeps moving, so an indicator's signal can appear and then vanish. This is called repainting. Adding `and barstate.isconfirmed` makes a signal wait for the close." },
      { p: "To include costs, add settings to `strategy()`:" },
      { code: `commission_type=strategy.commission.percent, commission_value=0.25, slippage=2` },
      { p: "Here `commission_value` is a percentage of each order, charged when you buy and again when you sell. `slippage` is counted in ticks, the smallest price step." },
    ],
    task: {
      text: "Add a 0.1% commission to this strategy, and watch what it does to the net profit. Leave slippage out.",
      starter: `${EMA_STRATEGY()}
if buySignal
    strategy.entry("Long", strategy.long)
if sellSignal
    strategy.close("Long")
`,
      solution: `${EMA_STRATEGY(`,
     commission_type=strategy.commission.percent, commission_value=0.1`)}
if buySignal
    strategy.entry("Long", strategy.long)
if sellSignal
    strategy.close("Long")
`,
      hint: "Inside `strategy(...)`, after `default_qty_value=50`, add a comma, then `commission_type=strategy.commission.percent, commission_value=0.1`.",
    },
  },
  {
    id: "alerts", part: "strategies", title: "Send alerts to GrowMoneyBot", minutes: 7,
    goal: "Get a message on your phone when your strategy trades.",
    body: [
      { p: "TradingView can send a message whenever your strategy places an order. Add `alert_message` to an order to say what the message should contain." },
      { p: "GrowMoneyBot reads messages in a format called JSON: names and values in curly brackets. Single quotes around the text let you use double quotes inside it, and `+` joins pieces together." },
      { code: `strategy.entry("Long", strategy.long,
     alert_message='{"type":"entry","action":"buy","ticker":"' + syminfo.ticker + '","price":' + str.tostring(close) + '}')` },
      { p: "Once the script is on your TradingView chart:" },
      { list: [
        "Create an alert and choose your strategy as the condition.",
        "Set the message to `{{strategy.order.alert_message}}`.",
        "Under Notifications, turn on Webhook URL and paste your personal URL from the Alerts page here.",
      ] },
      { note: "Webhooks need a paid TradingView plan with two-factor authentication. Keep your webhook URL private. GrowMoneyBot shows the alert but doesn't place the trade." },
    ],
    task: {
      text: "The entry already sends a message. Add one to `strategy.close()` with the type `exit`, the action `sell`, and the same ticker and price.",
      starter: `${EMA_STRATEGY()}
if buySignal
    strategy.entry("Long", strategy.long,
         alert_message='{"type":"entry","action":"buy","ticker":"' + syminfo.ticker + '","price":' + str.tostring(close) + '}')
if sellSignal
    strategy.close("Long")
`,
      solution: `${EMA_STRATEGY()}
if buySignal
    strategy.entry("Long", strategy.long,
         alert_message='{"type":"entry","action":"buy","ticker":"' + syminfo.ticker + '","price":' + str.tostring(close) + '}')
if sellSignal
    strategy.close("Long",
         alert_message='{"type":"exit","action":"sell","ticker":"' + syminfo.ticker + '","price":' + str.tostring(close) + '}')
`,
      hint: "Copy the whole `alert_message=...` part from the entry, then change `entry` to `exit` and `buy` to `sell`.",
      must: [
        { re: /strategy\s*\.\s*close\s*\([\s\S]*alert_message\s*=/, hint: "The trades are right. Now add `alert_message=` inside `strategy.close()`." },
        { re: /strategy\s*\.\s*close\s*\([\s\S]*"type"\s*:\s*"exit"/, hint: "The closing message needs `\"type\":\"exit\"`." },
        { re: /strategy\s*\.\s*close\s*\([\s\S]*"action"\s*:\s*"sell"/, hint: "The closing message needs `\"action\":\"sell\"`." },
        { re: /strategy\s*\.\s*close\s*\([\s\S]*"ticker"\s*:\s*"'\s*\+\s*syminfo\s*\.\s*ticker\s*\+\s*'"/, hint: "Include the ticker in the closing message, the same way the entry does." },
        { re: /strategy\s*\.\s*close\s*\([\s\S]*"price"\s*:\s*'\s*\+\s*str\s*\.\s*tostring\s*\(\s*close\s*\)\s*\+\s*'\s*\}/, hint: "Include the price in the closing message, and end it with `'}'`, the same way the entry does." },
      ],
    },
  },
];

export const pineLesson = (id) => PINE_LESSONS.find((l) => l.id === id) || null;

// Chosen so the exercises see winning and losing trades, a stop hit and a target hit
const SEED = 65;

/** Made-up daily prices with trends and pullbacks. Always the same, so answers can be checked. */
export function practiceCandles(n = 300, seed = SEED) {
  const out = [];
  const start = Date.UTC(2025, 0, 1) / 1000;
  let price = 100;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const r2 = (v) => Math.round(v * 100) / 100;
  for (let i = 0; i < n; i++) {
    const open = r2(price);
    price = Math.max(5, price * (1 + Math.sin(i / 9) * 0.006 + (rnd() - 0.5) * 0.045));
    const close = r2(price);
    out.push({
      time: start + i * 86400, open, close,
      high: r2(Math.max(open, close) * (1 + rnd() * 0.008)),
      low: r2(Math.min(open, close) * (1 - rnd() * 0.008)),
      volume: Math.round(800 + rnd() ** 3 * 3000),
    });
  }
  return out;
}

// Remove // comments, but keep // inside quoted text
const stripComments = (code) =>
  code.replace(/"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|\/\/[^\n]*/g, (m) => (m.startsWith("//") ? "" : m));

const near = (a, b) => Math.abs(a - b) <= 1e-6 * Math.max(1, Math.abs(a), Math.abs(b));
const sameLine = (a, b) =>
  a.data.length === b.data.length && a.data.every((p, i) => p.time === b.data[i].time && near(p.value, b.data[i].value));
const markerTimes = (r) => r.markers.map((m) => m.time).sort((a, b) => a - b).join();
const sameTrades = (a, b, keys) =>
  a.length === b.length && a.every((t, i) => t.direction === b[i].direction && keys.every((k) => near(t[k], b[i][k])));

/**
 * Compare a learner's result with the solution's. Both are results of running a script on the
 * same candles: { lines, markers, strategy }. Returns { pass, message }.
 */
export function checkPineTask(task, code, got, want) {
  const fail = (message) => ({ pass: false, message });

  const lines = want.lines.filter((l) => l.data.length);
  const drawn = got.lines.filter((l) => l.data.length);
  const missing = lines.filter((l) => !drawn.some((g) => sameLine(g, l)));
  if (missing.length) {
    if (!drawn.length) return fail("Your script runs, but it doesn't draw anything yet.");
    const names = missing.map((l) => (l.name.startsWith("#") ? "a line" : `"${l.name}"`)).join(" and ");
    return fail(`Not yet: ${names} ${missing.length > 1 ? "are" : "is"} missing or has different values than expected.`);
  }
  if (markerTimes(got) !== markerTimes(want)) {
    return fail(got.markers.length < want.markers.length
      ? "Not yet: some bars that should be marked aren't."
      : "Not yet: the markers aren't on the expected bars.");
  }
  if (want.strategy) {
    if (!got.strategy) return fail("This needs to be a strategy. Keep `strategy()` at the top.");
    const a = got.strategy.trades, b = want.strategy.trades;
    if (!a.length) return fail("Your script runs, but it doesn't complete any trades yet.");
    if (!sameTrades(a, b, ["entryTime", "exitTime", "entryPrice", "exitPrice"])) {
      return fail("Not yet: the trades don't open and close where expected.");
    }
    if (!sameTrades(a, b, ["qty", "pnl"])) return fail("The trades are in the right places, but their size or costs differ from the task.");
  }
  const clean = stripComments(code);
  for (const m of task.must || []) if (!m.re.test(clean)) return fail(m.hint);
  return { pass: true, message: "Correct! Your script does exactly what the task asks." };
}
