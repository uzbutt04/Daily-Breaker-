// Built-in indicators, written in the same Pine-style language the editor runs, so the owner can open any
// of them in the Pine Editor as a starting point.

export interface BuiltIn {
  key: string;
  name: string;
  about: string;
  src: string;
}

export const BUILTINS: BuiltIn[] = [
  {
    key: "ema",
    name: "Moving Average Exponential",
    about: "EMA of the close. Add it more than once for 20 / 50 / 200.",
    src: `//@version=6
indicator("EMA", overlay=true)
len = input.int(20, "Length", minval=1)
src = input.source(close, "Source")
col = input.color(#F5DA97, "Colour")
plot(ta.ema(src, len), "EMA", color=col, linewidth=2)`,
  },
  {
    key: "sma",
    name: "Moving Average Simple",
    about: "Simple average of the last N closes.",
    src: `//@version=6
indicator("SMA", overlay=true)
len = input.int(50, "Length", minval=1)
src = input.source(close, "Source")
plot(ta.sma(src, len), "SMA", color=#7AA7FF, linewidth=2)`,
  },
  {
    key: "bb",
    name: "Bollinger Bands",
    about: "20-period average with bands 2 standard deviations away.",
    src: `//@version=6
indicator("BB", overlay=true)
len = input.int(20, "Length", minval=1)
mult = input.float(2.0, "StdDev", minval=0.1, step=0.1)
[basis, upper, lower] = ta.bb(close, len, mult)
plot(basis, "Basis", color=color.new(#F4F1EA, 55))
plot(upper, "Upper", color=color.new(#8C7BFF, 20))
plot(lower, "Lower", color=color.new(#8C7BFF, 20))`,
  },
  {
    key: "vwap",
    name: "VWAP",
    about: "Volume-weighted average price, restarts each day (UTC).",
    src: `//@version=6
indicator("VWAP", overlay=true)
plot(ta.vwap(hlc3), "VWAP", color=#D98FB5, linewidth=2)`,
  },
  {
    key: "supertrend",
    name: "Supertrend",
    about: "ATR trailing line that flips with the trend.",
    src: `//@version=6
indicator("Supertrend", overlay=true)
factor = input.float(3.0, "Factor", step=0.1)
atrLen = input.int(10, "ATR length")
[st, dir] = ta.supertrend(factor, atrLen)
plot(st, "Supertrend", color = dir < 0 ? #2ED6A0 : #FF5C72, linewidth=2, style=plot.style_linebr)
plotshape(dir < 0 and dir[1] > 0, "Up", shape.triangleup, location.belowbar, #2ED6A0)
plotshape(dir > 0 and dir[1] < 0, "Down", shape.triangledown, location.abovebar, #FF5C72)`,
  },
  {
    key: "donchian",
    name: "Donchian Channels",
    about: "Highest high and lowest low of the last N candles.",
    src: `//@version=6
indicator("Donchian", overlay=true)
len = input.int(20, "Length")
up = ta.highest(high, len)
dn = ta.lowest(low, len)
plot(up, "Upper", color=#4FD1E8)
plot(math.avg(up, dn), "Basis", color=color.new(#4FD1E8, 60))
plot(dn, "Lower", color=#4FD1E8)`,
  },
  {
    key: "pivots",
    name: "Pivot highs and lows",
    about: "Marks swing highs and lows (5 candles each side).",
    src: `//@version=6
indicator("Pivots", overlay=true)
left = input.int(5, "Left")
right = input.int(5, "Right")
ph = ta.pivothigh(high, left, right)
pl = ta.pivotlow(low, left, right)
plotshape(not na(ph), "Pivot high", shape.triangledown, location.abovebar, #FF5C72, offset=-right)
plotshape(not na(pl), "Pivot low", shape.triangleup, location.belowbar, #2ED6A0, offset=-right)`,
  },
  {
    key: "rsi",
    name: "Relative Strength Index",
    about: "Momentum from 0 to 100. Above 70 is stretched up, below 30 stretched down.",
    src: `//@version=6
indicator("RSI", overlay=false)
len = input.int(14, "Length", minval=1)
src = input.source(close, "Source")
r = ta.rsi(src, len)
plot(r, "RSI", color=#8C7BFF, linewidth=2)
plot(ta.sma(r, 14), "RSI MA", color=color.new(#E7C26B, 30))
hline(70, "Overbought", color=#FF5C72)
hline(50, "Middle", color=#5A6178, linestyle=hline.style_dotted)
hline(30, "Oversold", color=#2ED6A0)`,
  },
  {
    key: "macd",
    name: "MACD",
    about: "Difference of two EMAs, its signal line and histogram.",
    src: `//@version=6
indicator("MACD", overlay=false)
fast = input.int(12, "Fast")
slow = input.int(26, "Slow")
sig = input.int(9, "Signal")
[m, s, h] = ta.macd(close, fast, slow, sig)
plot(h, "Histogram", style=plot.style_columns, color = h >= 0 ? (h > h[1] ? #2ED6A0 : color.new(#2ED6A0, 50)) : (h < h[1] ? #FF5C72 : color.new(#FF5C72, 50)))
plot(m, "MACD", color=#7AA7FF, linewidth=2)
plot(s, "Signal", color=#E7C26B)
hline(0, "Zero", color=#5A6178)`,
  },
  {
    key: "stoch",
    name: "Stochastic",
    about: "Where the close sits in the recent high-low range.",
    src: `//@version=6
indicator("Stoch", overlay=false)
k = input.int(14, "%K length")
d = input.int(3, "%D smoothing")
kk = ta.sma(ta.stoch(close, high, low, k), 3)
plot(kk, "%K", color=#7AA7FF, linewidth=2)
plot(ta.sma(kk, d), "%D", color=#E7C26B)
hline(80, "Upper", color=#5A6178)
hline(20, "Lower", color=#5A6178)`,
  },
  {
    key: "atr",
    name: "Average True Range",
    about: "Average candle range: how much the coin usually moves.",
    src: `//@version=6
indicator("ATR", overlay=false)
len = input.int(14, "Length")
plot(ta.atr(len), "ATR", color=#F59E42, linewidth=2)`,
  },
  {
    key: "adx",
    name: "ADX / DMI",
    about: "Trend strength (ADX) and direction (+DI / −DI).",
    src: `//@version=6
indicator("ADX", overlay=false)
len = input.int(14, "DI length")
sm = input.int(14, "ADX smoothing")
[p, m, adx] = ta.dmi(len, sm)
plot(adx, "ADX", color=#E7C26B, linewidth=2)
plot(p, "+DI", color=#2ED6A0)
plot(m, "-DI", color=#FF5C72)
hline(25, "Trend", color=#5A6178)`,
  },
  {
    key: "cci",
    name: "Commodity Channel Index",
    about: "Distance from the average, in units of typical deviation.",
    src: `//@version=6
indicator("CCI", overlay=false)
len = input.int(20, "Length")
plot(ta.cci(hlc3, len), "CCI", color=#4FD1E8, linewidth=2)
hline(100, "Upper", color=#5A6178)
hline(-100, "Lower", color=#5A6178)`,
  },
  {
    key: "obv",
    name: "On Balance Volume",
    about: "Running total of volume on up candles minus down candles.",
    src: `//@version=6
indicator("OBV", overlay=false)
o = ta.obv
plot(o, "OBV", color=#7AA7FF, linewidth=2)
plot(ta.ema(o, 21), "OBV EMA", color=#E7C26B)`,
  },
];

export const builtinByKey = (k: string) => BUILTINS.find((b) => b.key === k);

/** Starting points offered in the Pine Editor. */
export const TEMPLATES: { name: string; src: string }[] = [
  {
    name: "Blank indicator",
    src: `//@version=6
indicator("My indicator", overlay=true)

len = input.int(20, "Length")
plot(ta.ema(close, len), "EMA", color=#E7C26B, linewidth=2)
`,
  },
  {
    name: "EMA cross with buy / sell marks",
    src: `//@version=6
indicator("EMA cross", overlay=true)
fastLen = input.int(9, "Fast")
slowLen = input.int(21, "Slow")
fast = ta.ema(close, fastLen)
slow = ta.ema(close, slowLen)
plot(fast, "Fast", color=#E7C26B, linewidth=2)
plot(slow, "Slow", color=#7AA7FF, linewidth=2)
bull = ta.crossover(fast, slow)
bear = ta.crossunder(fast, slow)
plotshape(bull, "Buy", shape.triangleup, location.belowbar, #2ED6A0, text="BUY")
plotshape(bear, "Sell", shape.triangledown, location.abovebar, #FF5C72, text="SELL")
alertcondition(bull, "Bullish cross", "Fast EMA crossed above slow EMA")
alertcondition(bear, "Bearish cross", "Fast EMA crossed below slow EMA")
`,
  },
  {
    name: "Oscillator in its own pane",
    src: `//@version=6
indicator("My oscillator", overlay=false)
len = input.int(14, "Length")
r = ta.rsi(close, len)
plot(r, "RSI", color = r > 70 ? #FF5C72 : r < 30 ? #2ED6A0 : #8C7BFF, linewidth=2)
hline(70)
hline(30)
bgcolor(r > 70 ? color.new(#FF5C72, 88) : r < 30 ? color.new(#2ED6A0, 88) : na)
`,
  },
  {
    name: "Daily level break (simple)",
    src: `//@version=6
// A simple take on the idea: mark candles that close below the lowest low of the last N candles.
indicator("Range break", overlay=true)
len = input.int(24, "Look-back candles")
lo = ta.lowest(low, len)[1]
hi = ta.highest(high, len)[1]
plot(lo, "Range low", color=color.new(#FF5C72, 30), style=plot.style_stepline)
plot(hi, "Range high", color=color.new(#2ED6A0, 30), style=plot.style_stepline)
brokeDown = close < lo and close[1] >= lo[1]
brokeUp = close > hi and close[1] <= hi[1]
plotshape(brokeDown, "Break down", shape.triangledown, location.abovebar, #FF5C72, text="break")
plotshape(brokeUp, "Break up", shape.triangleup, location.belowbar, #2ED6A0, text="break")
barcolor(brokeDown ? #FF5C72 : brokeUp ? #2ED6A0 : na)
`,
  },
];
