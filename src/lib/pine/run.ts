// Runs a parsed Pine-style script bar by bar, the way TradingView does: every line runs once per candle,
// variables keep their history (x[1]), `var` keeps its value between candles, and every ta.* call has
// its own memory. Output: plots, horizontal lines, shapes, background / bar colours, inputs and alerts.
import { parse, PineError, type Node, type Stmt } from "./parse";

export { PineError };

export interface Bar {
  t: number;
  o: number;
  h: number;
  l: number;
  c: number;
  v: number;
}
export type InputType = "int" | "float" | "bool" | "string" | "source" | "color" | "timeframe";
export interface PineInput {
  key: string;
  title: string;
  type: InputType;
  def: unknown;
  options?: unknown[];
  min?: number;
  max?: number;
  step?: number;
}
export type PlotKind = "line" | "histogram" | "columns" | "circles" | "area" | "step" | "cross";
export interface PlotOut {
  title: string;
  kind: PlotKind;
  values: (number | null)[];
  colors: (string | null)[];
  width: number;
  color: string;
}
export interface ShapeOut {
  i: number;
  pos: "above" | "below" | "in";
  shape: "arrowUp" | "arrowDown" | "circle" | "square";
  color: string;
  text?: string;
}
export interface HLineOut {
  price: number;
  title: string;
  color: string;
  style: "solid" | "dashed" | "dotted";
}
export interface RunOut {
  title: string;
  short: string;
  overlay: boolean;
  plots: PlotOut[];
  hlines: HLineOut[];
  shapes: ShapeOut[];
  bg: (string | null)[] | null;
  barColors: (string | null)[] | null;
  inputs: PineInput[];
  warnings: string[];
  alerts: { title: string; message: string; firedLast: boolean }[];
  ms: number;
}

type V = number | boolean | string | null | V[] | { plot: number } | { hline: number };
const isNa = (v: V | undefined): v is null | undefined => v === null || v === undefined || (typeof v === "number" && !Number.isFinite(v));
const num = (v: V | undefined): number | null => (isNa(v) ? null : typeof v === "number" ? v : typeof v === "boolean" ? (v ? 1 : 0) : null);
const truthy = (v: V | undefined) => !isNa(v) && v !== false && v !== 0;

const COLORS: Record<string, string> = {
  aqua: "rgba(0,188,212,1)", black: "rgba(54,58,69,1)", blue: "rgba(33,150,243,1)", fuchsia: "rgba(224,64,251,1)", gray: "rgba(120,123,134,1)",
  green: "rgba(76,175,80,1)", lime: "rgba(0,230,118,1)", maroon: "rgba(136,14,79,1)", navy: "rgba(49,27,146,1)", olive: "rgba(128,128,0,1)",
  orange: "rgba(255,152,0,1)", purple: "rgba(156,39,176,1)", red: "rgba(242,54,69,1)", silver: "rgba(178,181,190,1)", teal: "rgba(0,137,123,1)",
  white: "rgba(255,255,255,1)", yellow: "rgba(255,235,59,1)",
};
const parseRgba = (c: string): [number, number, number, number] => {
  const m = /rgba?\(([^)]+)\)/.exec(c);
  if (!m) return [128, 128, 128, 1];
  const p = m[1].split(",").map((x) => parseFloat(x));
  return [p[0], p[1], p[2], p[3] ?? 1];
};

interface Slot {
  cur: V;
  hist: V[];
  isVar: boolean;
  init: boolean;
}
interface Fn {
  params: { n: string; d: Node | null }[];
  body: Stmt[];
}
class Brk {}
class Cont {}

const BUILTIN_SERIES = new Set(["open", "high", "low", "close", "volume", "hl2", "hlc3", "ohlc4", "hlcc4", "time", "time_close", "bar_index"]);

export function runPine(src: string, bars: Bar[], inputVals: Record<string, unknown> = {}, tf = "60", ticker = "BTCUSDT"): RunOut {
  const t0 = typeof performance !== "undefined" ? performance.now() : Date.now();
  const prog = parse(src);
  const out: RunOut = { title: "Script", short: "Script", overlay: false, plots: [], hlines: [], shapes: [], bg: null, barColors: null, inputs: [], warnings: [], alerts: [], ms: 0 };
  const warned = new Set<string>();
  const warn = (w: string) => {
    if (!warned.has(w)) {
      warned.add(w);
      out.warnings.push(w);
    }
  };
  if (!prog.some((s) => s.k === "expr" && s.e.k === "call" && (s.e.f === "indicator" || s.e.f === "study" || s.e.f === "strategy")))
    warn('Add indicator("My script", overlay=true) at the top to name the script and pick where it shows.');

  const n = bars.length;
  let i = 0;
  let ops = 0;
  const fns = new Map<string, Fn>();
  const slots = new Map<string, Slot>();
  const allSlots: Slot[] = [];
  const sites = new Map<string, V[]>();
  const states = new Map<string, Record<string, unknown>>();
  const plotSite = new Map<string, number>();
  const hlineSite = new Map<string, number>();
  const inputSite = new Map<string, PineInput>();
  const alertSite = new Map<string, { title: string; message: string; firedLast: boolean }>();

  const bar = (k = 0): Bar | null => (i - k >= 0 && i - k < n ? bars[i - k] : null);
  const series = (name: string, k = 0): V => {
    const b = bar(k);
    if (!b) return null;
    switch (name) {
      case "open": return b.o;
      case "high": return b.h;
      case "low": return b.l;
      case "close": return b.c;
      case "volume": return b.v;
      case "hl2": return (b.h + b.l) / 2;
      case "hlc3": return (b.h + b.l + b.c) / 3;
      case "ohlc4": return (b.o + b.h + b.l + b.c) / 4;
      case "hlcc4": return (b.h + b.l + 2 * b.c) / 4;
      case "time": return b.t;
      case "time_close": return b.t + (bars[1] ? bars[1].t - bars[0].t : 0);
      case "bar_index": return i - k;
    }
    return null;
  };

  const st = (key: string) => {
    let s = states.get(key);
    if (!s) states.set(key, (s = {}));
    return s;
  };

  // ------------------------------------------------------------ ta helpers (all keep their own memory)
  type S = Record<string, unknown>;
  const buf = (s: S, v: V, len: number): (number | null)[] => {
    const b = ((s.b as (number | null)[]) ??= []);
    if (s.at !== i) {
      b.push(num(v));
      if (b.length > Math.max(len, 1) + 1) b.shift();
      s.at = i;
    } else b[b.length - 1] = num(v);
    return b;
  };
  const win = (b: (number | null)[], len: number) => (b.length >= len ? b.slice(b.length - len) : null);
  const smaF = (s: S, v: V, len: number) => {
    const w = win(buf(s, v, len), len);
    if (!w || w.some((x) => x === null)) return null;
    return (w as number[]).reduce((a, x) => a + x, 0) / len;
  };
  const sumF = (s: S, v: V, len: number) => {
    const w = win(buf(s, v, len), len);
    if (!w || w.some((x) => x === null)) return null;
    return (w as number[]).reduce((a, x) => a + x, 0);
  };
  const emaF = (s: S, v: V, len: number, alpha: number) => {
    const x = num(v);
    if (s.at === i) return s.cur as number | null;
    s.at = i;
    if (x === null) return (s.cur = (s.prev as number | null) ?? null);
    if (s.prev === undefined || s.prev === null) {
      const seed = ((s.seed as number[]) ??= []);
      seed.push(x);
      if (seed.length < len) return (s.cur = null);
      s.prev = seed.reduce((a, y) => a + y, 0) / len;
      return (s.cur = s.prev as number);
    }
    s.prev = alpha * x + (1 - alpha) * (s.prev as number);
    return (s.cur = s.prev as number);
  };
  const wmaF = (s: S, v: V, len: number) => {
    const w = win(buf(s, v, len), len);
    if (!w || w.some((x) => x === null)) return null;
    let a = 0, d = 0;
    (w as number[]).forEach((x, k) => {
      a += x * (k + 1);
      d += k + 1;
    });
    return a / d;
  };
  const prevF = (s: S, v: V, k: number) => {
    const b = buf(s, v, k + 1);
    return b.length > k ? b[b.length - 1 - k] : null;
  };
  const extreme = (s: S, v: V, len: number, max: boolean) => {
    const w = win(buf(s, v, len), len);
    if (!w || w.some((x) => x === null)) return null;
    return max ? Math.max(...(w as number[])) : Math.min(...(w as number[]));
  };
  const stdevF = (s: S, v: V, len: number) => {
    const w = win(buf(s, v, len), len);
    if (!w || w.some((x) => x === null)) return null;
    const m = (w as number[]).reduce((a, x) => a + x, 0) / len;
    return Math.sqrt((w as number[]).reduce((a, x) => a + (x - m) ** 2, 0) / len);
  };
  const trF = () => {
    const b = bar(), p = bar(1);
    if (!b) return null;
    if (!p) return b.h - b.l;
    return Math.max(b.h - b.l, Math.abs(b.h - p.c), Math.abs(b.l - p.c));
  };
  const sub = (s: S, k: string) => ((s[k] as S) ??= {});

  function ta(f: string, a: V[], s: S): V {
    const L = (k: number, d?: number) => {
      const x = num(a[k]);
      if (x === null) {
        if (d !== undefined) return d;
        throw new Error(`${f}: length is missing`);
      }
      return Math.max(1, Math.round(x));
    };
    switch (f) {
      case "sma": return smaF(s, a[0], L(1));
      case "ema": return emaF(s, a[0], L(1), 2 / (L(1) + 1));
      case "rma": return emaF(s, a[0], L(1), 1 / L(1));
      case "wma": return wmaF(s, a[0], L(1));
      case "hma": {
        const len = L(1);
        const h = Math.max(1, Math.round(len / 2));
        const w1 = wmaF(sub(s, "a"), a[0], h), w2 = wmaF(sub(s, "b"), a[0], len);
        return wmaF(sub(s, "c"), w1 === null || w2 === null ? null : 2 * w1 - w2, Math.max(1, Math.round(Math.sqrt(len))));
      }
      case "vwma": {
        const b = bar()!;
        const x = num(a[0]);
        const pv = smaF(sub(s, "a"), x === null ? null : x * b.v, L(1)), vv = smaF(sub(s, "b"), b.v, L(1));
        return pv === null || !vv ? null : pv / vv;
      }
      case "rsi": {
        const x = num(a[0]);
        const p = prevF(sub(s, "p"), x, 1);
        const ch = x === null || p === null ? null : x - p;
        const up = emaF(sub(s, "u"), ch === null ? null : Math.max(ch, 0), L(1), 1 / L(1));
        const dn = emaF(sub(s, "d"), ch === null ? null : Math.max(-ch, 0), L(1), 1 / L(1));
        if (up === null || dn === null) return null;
        return dn === 0 ? 100 : up === 0 ? 0 : 100 - 100 / (1 + up / dn);
      }
      case "tr": return trF();
      case "atr": return emaF(s, trF(), L(0), 1 / L(0));
      case "stdev": return stdevF(s, a[0], L(1));
      case "variance": {
        const sd = stdevF(s, a[0], L(1));
        return sd === null ? null : sd * sd;
      }
      case "dev": {
        const len = L(1);
        const w = win(buf(s, a[0], len), len);
        if (!w || w.some((x) => x === null)) return null;
        const m = (w as number[]).reduce((q, x) => q + x, 0) / len;
        return (w as number[]).reduce((q, x) => q + Math.abs(x - m), 0) / len;
      }
      case "highest":
      case "lowest": {
        const one = a.length === 1;
        return extreme(s, one ? bar()!.h * (f === "highest" ? 1 : 0) + (f === "lowest" ? bar()!.l : 0) : a[0], one ? L(0) : L(1), f === "highest");
      }
      case "highestbars":
      case "lowestbars": {
        const one = a.length === 1;
        const len = one ? L(0) : L(1);
        const w = win(buf(s, one ? (f === "highestbars" ? bar()!.h : bar()!.l) : a[0], len), len);
        if (!w || w.some((x) => x === null)) return null;
        let best = 0;
        (w as number[]).forEach((x, k) => {
          if (f === "highestbars" ? x >= (w[best] as number) : x <= (w[best] as number)) best = k;
        });
        return -(len - 1 - best);
      }
      case "crossover":
      case "crossunder":
      case "cross": {
        const x = num(a[0]), y = num(a[1]);
        const px = prevF(sub(s, "a"), x, 1), py = prevF(sub(s, "b"), y, 1);
        if (x === null || y === null || px === null || py === null) return false;
        const over = x > y && px <= py, under = x < y && px >= py;
        return f === "crossover" ? over : f === "crossunder" ? under : over || under;
      }
      case "change":
      case "mom": {
        const len = a.length > 1 ? L(1) : 1;
        const x = num(a[0]);
        if (typeof a[0] === "boolean") {
          const p = prevF(s, a[0] ? 1 : 0, len);
          return p === null ? null : (a[0] ? 1 : 0) !== p;
        }
        const p = prevF(s, x, len);
        return x === null || p === null ? null : x - p;
      }
      case "roc": {
        const x = num(a[0]);
        const p = prevF(s, x, L(1));
        return x === null || p === null || p === 0 ? null : (100 * (x - p)) / p;
      }
      case "cum": {
        const x = num(a[0]);
        if (s.at !== i) {
          s.base = (s.sum as number) ?? 0;
          s.at = i;
        }
        s.sum = (s.base as number) + (x ?? 0);
        return s.sum as number;
      }
      case "macd": {
        const f1 = emaF(sub(s, "f"), a[0], L(1), 2 / (L(1) + 1));
        const s1 = emaF(sub(s, "s"), a[0], L(2), 2 / (L(2) + 1));
        const m = f1 === null || s1 === null ? null : f1 - s1;
        const sg = emaF(sub(s, "g"), m, L(3), 2 / (L(3) + 1));
        return [m, sg, m === null || sg === null ? null : m - sg];
      }
      case "bb":
      case "bbw": {
        const mult = num(a[2]) ?? 2;
        const m = smaF(sub(s, "m"), a[0], L(1));
        const sd = stdevF(sub(s, "d"), a[0], L(1));
        if (m === null || sd === null) return f === "bb" ? [null, null, null] : null;
        return f === "bb" ? [m, m + mult * sd, m - mult * sd] : (2 * mult * sd) / m;
      }
      case "stoch": {
        const len = L(3);
        const hh = extreme(sub(s, "h"), a[1], len, true), ll = extreme(sub(s, "l"), a[2], len, false);
        const x = num(a[0]);
        return x === null || hh === null || ll === null || hh === ll ? null : (100 * (x - ll)) / (hh - ll);
      }
      case "wpr": {
        const len = L(0);
        const b = bar()!;
        const hh = extreme(sub(s, "h"), b.h, len, true), ll = extreme(sub(s, "l"), b.l, len, false);
        return hh === null || ll === null || hh === ll ? null : (-100 * (hh - b.c)) / (hh - ll);
      }
      case "cci": {
        const len = L(1);
        const x = num(a[0]);
        const w = win(buf(s, x, len), len);
        if (!w || w.some((q) => q === null) || x === null) return null;
        const m = (w as number[]).reduce((q, y) => q + y, 0) / len;
        const d = (w as number[]).reduce((q, y) => q + Math.abs(y - m), 0) / len;
        return d === 0 ? 0 : (x - m) / (0.015 * d);
      }
      case "mfi": {
        const len = L(1);
        const x = num(a[0]);
        const p = prevF(sub(s, "p"), x, 1);
        const mf = x === null ? null : x * bar()!.v;
        const up = sumF(sub(s, "u"), p !== null && x !== null && x > p ? mf : 0, len);
        const dn = sumF(sub(s, "d"), p !== null && x !== null && x < p ? mf : 0, len);
        return up === null || dn === null ? null : dn === 0 ? 100 : 100 - 100 / (1 + up / dn);
      }
      case "vwap": {
        const b = bar()!;
        const day = Math.floor(b.t / 86_400_000);
        if (s.at !== i) {
          if (s.day !== day) {
            s.day = day;
            s.bpv = 0;
            s.bv = 0;
          } else {
            s.bpv = s.pv;
            s.bv = s.v;
          }
          s.at = i;
        }
        const x = num(a[0]) ?? (b.h + b.l + b.c) / 3;
        s.pv = (s.bpv as number) + x * b.v;
        s.v = (s.bv as number) + b.v;
        return (s.v as number) ? (s.pv as number) / (s.v as number) : x;
      }
      case "obv": {
        const b = bar()!, p = bar(1);
        if (s.at !== i) {
          s.base = (s.val as number) ?? 0;
          s.at = i;
        }
        s.val = (s.base as number) + (p ? Math.sign(b.c - p.c) * b.v : 0);
        return s.val as number;
      }
      case "valuewhen": {
        const list = ((s.list as V[]) ??= []);
        if (s.at !== i) {
          s.at = i;
          if (truthy(a[0])) list.push(a[1]);
          if (list.length > 200) list.shift();
        }
        const occ = Math.round(num(a[2]) ?? 0);
        return list.length > occ ? list[list.length - 1 - occ] : null;
      }
      case "barssince": {
        if (s.at !== i) {
          s.at = i;
          if (truthy(a[0])) s.last = i;
        }
        return s.last === undefined ? null : i - (s.last as number);
      }
      case "pivothigh":
      case "pivotlow": {
        const three = a.length >= 3;
        const src = three ? a[0] : f === "pivothigh" ? bar()!.h : bar()!.l;
        const left = three ? L(1) : L(0), right = three ? L(2) : L(1);
        const len = left + right + 1;
        const w = win(buf(s, src, len), len);
        if (!w || w.some((x) => x === null)) return null;
        const c = w[left] as number;
        const ok = (w as number[]).every((x, k) => k === left || (f === "pivothigh" ? x < c : x > c));
        return ok ? c : null;
      }
      case "supertrend": {
        const factor = num(a[0]) ?? 3;
        const atr = emaF(sub(s, "a"), trF(), L(1), 1 / L(1));
        const b = bar()!;
        const src = (b.h + b.l) / 2;
        if (s.at !== i) {
          s.at = i;
          s.pU = s.U;
          s.pL = s.Lo;
          s.pD = s.D;
          s.pS = s.S;
          s.pc = s.c;
        }
        s.c = b.c;
        if (atr === null) return [null, null];
        let up = src + factor * atr, lo = src - factor * atr;
        const pU = s.pU as number | undefined, pL = s.pL as number | undefined, pc = s.pc as number | undefined;
        lo = pL !== undefined && pc !== undefined && !(lo > pL || pc < pL) ? pL : lo;
        up = pU !== undefined && pc !== undefined && !(up < pU || pc > pU) ? pU : up;
        let dir: number;
        if (s.pS === undefined) dir = 1;
        else if (s.pS === pU) dir = b.c > up ? -1 : 1;
        else dir = b.c < lo ? 1 : -1;
        s.U = up;
        s.Lo = lo;
        s.D = dir;
        s.S = dir === -1 ? lo : up;
        return [s.S as number, dir];
      }
      case "dmi": {
        const len = L(0), sm = L(1);
        const b = bar()!, p = bar(1);
        const upM = p ? b.h - p.h : 0, dnM = p ? p.l - b.l : 0;
        const plusDM = upM > dnM && upM > 0 ? upM : 0, minusDM = dnM > upM && dnM > 0 ? dnM : 0;
        const trR = emaF(sub(s, "t"), trF(), len, 1 / len);
        const pR = emaF(sub(s, "p"), plusDM, len, 1 / len), mR = emaF(sub(s, "m"), minusDM, len, 1 / len);
        if (trR === null || pR === null || mR === null || trR === 0) return [null, null, null];
        const pl = (100 * pR) / trR, mi = (100 * mR) / trR;
        const dx = pl + mi === 0 ? 0 : (100 * Math.abs(pl - mi)) / (pl + mi);
        return [pl, mi, emaF(sub(s, "x"), dx, sm, 1 / sm)];
      }
      case "linreg": {
        const len = L(1), off = Math.round(num(a[2]) ?? 0);
        const w = win(buf(s, a[0], len), len);
        if (!w || w.some((x) => x === null)) return null;
        let sx = 0, sy = 0, sxy = 0, sxx = 0;
        (w as number[]).forEach((y, x) => {
          sx += x;
          sy += y;
          sxy += x * y;
          sxx += x * x;
        });
        const slope = (len * sxy - sx * sy) / (len * sxx - sx * sx || 1);
        const icp = (sy - slope * sx) / len;
        return icp + slope * (len - 1 - off);
      }
      case "rising":
      case "falling": {
        const len = L(1);
        const w = win(buf(s, a[0], len + 1), len + 1);
        if (!w || w.some((x) => x === null)) return false;
        const cur = w[len] as number;
        return (w.slice(0, len) as number[]).every((x) => (f === "rising" ? cur > x : cur < x));
      }
      case "median": {
        const len = L(1);
        const w = win(buf(s, a[0], len), len);
        if (!w || w.some((x) => x === null)) return null;
        const sorted = [...(w as number[])].sort((x, y) => x - y);
        return len % 2 ? sorted[(len - 1) / 2] : (sorted[len / 2 - 1] + sorted[len / 2]) / 2;
      }
    }
    throw new Error(`ta.${f} is not available yet`);
  }

  // ------------------------------------------------------------ evaluation
  const lookup = (ctx: string[], name: string): Slot | undefined => {
    for (let k = ctx.length; k >= 0; k--) {
      const s = slots.get(`${ctx.slice(0, k).join("/")}|${name}`);
      if (s) return s;
    }
    return undefined;
  };
  const declare = (ctx: string[], name: string, isVar: boolean): Slot => {
    const key = `${ctx.join("/")}|${name}`;
    let s = slots.get(key);
    if (!s) {
      s = { cur: null, hist: [], isVar, init: false };
      slots.set(key, s);
      allSlots.push(s);
    }
    return s;
  };

  const constName = (v: string): V | undefined => {
    const [ns, k] = v.split(".");
    if (ns === "color" && k && COLORS[k]) return COLORS[k];
    if (["plot", "shape", "location", "size", "hline", "display", "position", "xloc", "yloc", "extend", "line", "label", "format", "text", "font", "order", "scale", "currency", "alert", "barmerge", "dividends", "earnings", "splits", "adjustment", "session"].includes(ns) && k) return v;
    switch (v) {
      case "math.pi": return Math.PI;
      case "math.e": return Math.E;
      case "math.phi": return 1.618033988749895;
      case "barstate.isfirst": return i === 0;
      case "barstate.islast": return i === n - 1;
      case "barstate.ishistory": return i < n - 1;
      case "barstate.isrealtime": return i === n - 1;
      case "barstate.isconfirmed": return i < n - 1;
      case "barstate.isnew": return true;
      case "last_bar_index": return n - 1;
      case "timeframe.period": return tf;
      case "timeframe.multiplier": return parseInt(tf) || 1;
      case "timeframe.isintraday": return /^\d+$/.test(tf);
      case "timeframe.isdaily": return tf === "D" || tf === "1D";
      case "timeframe.isweekly": return tf === "W" || tf === "1W";
      case "timeframe.ismonthly": return tf === "M" || tf === "1M";
      case "timeframe.isminutes": return /^\d+$/.test(tf);
      case "syminfo.ticker": return ticker;
      case "syminfo.tickerid": return `MEXC:${ticker}.P`;
      case "syminfo.mintick": {
        const c = bars[n - 1]?.c ?? 1;
        return c >= 1000 ? 0.1 : c >= 100 ? 0.01 : c >= 1 ? 0.001 : c >= 0.01 ? 0.0001 : 0.000001;
      }
      case "syminfo.currency": return "USDT";
      case "timenow": return Date.now();
    }
    const b = bar();
    if (b) {
      const d = new Date(b.t);
      switch (v) {
        case "year": return d.getUTCFullYear();
        case "month": return d.getUTCMonth() + 1;
        case "dayofmonth": return d.getUTCDate();
        case "dayofweek": return d.getUTCDay() + 1;
        case "hour": return d.getUTCHours();
        case "minute": return d.getUTCMinutes();
        case "second": return d.getUTCSeconds();
        case "weekofyear": return Math.ceil(((+d - Date.UTC(d.getUTCFullYear(), 0, 1)) / 86_400_000 + 1) / 7);
      }
    }
    if (v.startsWith("dayofweek.")) return ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"].indexOf(v.slice(10)) + 1;
    return undefined;
  };

  const ev = (e: Node, ctx: string[]): V => {
    if (++ops > 8_000_000) throw new PineError("The script is doing too much work per candle (a loop may never end).", e.line);
    switch (e.k) {
      case "num": return e.v;
      case "str": return e.v;
      case "bool": return e.v;
      case "na": return null;
      case "color": return e.v;
      case "arr": return e.items.map((x) => ev(x, ctx));
      case "name": {
        const s = lookup(ctx, e.v);
        if (s) return s.cur;
        if (BUILTIN_SERIES.has(e.v)) return series(e.v);
        if (e.v === "ta.tr") return trF();
        if (e.v === "ta.vwap") return ta("vwap", [null], st(`${ctx.join("/")}#${e.id}`));
        if (e.v === "ta.obv") return ta("obv", [], st(`${ctx.join("/")}#${e.id}`));
        const c = constName(e.v);
        if (c !== undefined) return c;
        throw new PineError(`"${e.v}" is not defined.`, e.line);
      }
      case "un": {
        const a = ev(e.a, ctx);
        if (e.op === "not") return isNa(a) ? null : !truthy(a);
        const x = num(a);
        return x === null ? null : e.op === "-" ? -x : x;
      }
      case "bin": {
        if (e.op === "and") return truthy(ev(e.a, ctx)) ? truthy(ev(e.b, ctx)) : false;
        if (e.op === "or") return truthy(ev(e.a, ctx)) ? true : truthy(ev(e.b, ctx));
        const a = ev(e.a, ctx), b = ev(e.b, ctx);
        if (e.op === "+" && (typeof a === "string" || typeof b === "string")) return `${a ?? "NaN"}${b ?? "NaN"}`;
        if (e.op === "==" || e.op === "!=") {
          if (isNa(a) || isNa(b)) return null;
          const same = typeof a === "number" && typeof b === "number" ? Math.abs(a - b) < 1e-12 * Math.max(1, Math.abs(a)) : a === b;
          return e.op === "==" ? same : !same;
        }
        const x = num(a), y = num(b);
        if (x === null || y === null) return e.op === "<" || e.op === ">" || e.op === "<=" || e.op === ">=" ? false : null;
        switch (e.op) {
          case "+": return x + y;
          case "-": return x - y;
          case "*": return x * y;
          case "/": return y === 0 ? null : x / y;
          case "%": return y === 0 ? null : x % y;
          case "<": return x < y;
          case ">": return x > y;
          case "<=": return x <= y;
          case ">=": return x >= y;
        }
        return null;
      }
      case "tern": return truthy(ev(e.c, ctx)) ? ev(e.a, ctx) : ev(e.b, ctx);
      case "ifx": {
        if (truthy(ev(e.c, ctx))) return execBlock(e.a, ctx);
        return e.b ? execBlock(e.b, ctx) : null;
      }
      case "idx": {
        const k = Math.round(num(ev(e.i, ctx)) ?? 0);
        if (k < 0) throw new PineError("History offsets can't be negative (no looking into the future).", e.line);
        if (e.a.k === "name") {
          const s = lookup(ctx, e.a.v);
          if (s) return k === 0 ? s.cur : (s.hist[i - k] ?? null);
          if (BUILTIN_SERIES.has(e.a.v)) return series(e.a.v, k);
          const v = ev(e.a, ctx);
          if (Array.isArray(v)) return v[k] ?? null;
        }
        // any other expression: remember its value on every candle
        const key = `${ctx.join("/")}#${e.id}`;
        let h = sites.get(key);
        if (!h) sites.set(key, (h = []));
        const v = ev(e.a, ctx);
        h[i] = v;
        return k === 0 ? v : (h[i - k] ?? null);
      }
      case "call": return call(e, ctx);
    }
  };

  const args = (e: Extract<Node, { k: "call" }>, ctx: string[], names: string[]) => names.map((nm, k) => (e.named[nm] ? ev(e.named[nm], ctx) : e.args[k] ? ev(e.args[k], ctx) : undefined)) as (V | undefined)[];
  const node = (e: Extract<Node, { k: "call" }>, names: string[], nm: string) => e.named[nm] ?? e.args[names.indexOf(nm)];
  const strOf = (v: V | undefined) => (v === undefined || v === null ? "" : String(v));
  const colorOf = (v: V | undefined, d: string) => (typeof v === "string" && v.startsWith("rgba") ? v : v === null ? null : d);

  const call = (e: Extract<Node, { k: "call" }>, ctx: string[]): V => {
    const f = e.f;
    const key = `${ctx.join("/")}#${e.id}`;
    const user = fns.get(f);
    if (user) {
      const c2 = [...ctx, String(e.id)];
      user.params.forEach((p, k) => {
        const v = e.named[p.n] ? ev(e.named[p.n], ctx) : e.args[k] ? ev(e.args[k], ctx) : p.d ? ev(p.d, ctx) : null;
        const s = declare(c2, p.n, false);
        s.cur = v;
      });
      return execBlock(user.body, c2);
    }
    if (f.startsWith("ta.")) {
      const a = e.args.map((x) => ev(x, ctx));
      const nm: Record<string, number> = { source: 0, length: 1, src: 0, len: 1 };
      for (const [k, v] of Object.entries(e.named)) {
        const at = nm[k] ?? (k === "mult" ? 2 : k === "fastlen" || k === "fastLength" ? 1 : k === "slowlen" || k === "slowLength" ? 2 : k === "siglen" || k === "signalLength" ? 3 : k === "occurrence" ? 2 : k === "leftbars" ? (a.length >= 2 ? 1 : 0) : k === "rightbars" ? (a.length >= 2 ? 2 : 1) : -1);
        if (at >= 0) a[at] = ev(v, ctx);
      }
      try {
        return ta(f.slice(3), a, st(key));
      } catch (err) {
        throw new PineError((err as Error).message, e.line);
      }
    }
    switch (f) {
      case "indicator":
      case "study": {
        if (i === 0) {
          const [title, short, overlay] = args(e, ctx, ["title", "shorttitle", "overlay"]);
          out.title = strOf(title) || "Script";
          out.short = strOf(short) || out.title;
          out.overlay = overlay === true;
        }
        return null;
      }
      case "strategy":
        throw new PineError('Strategies (strategy(...)) are not supported here yet. Change "strategy(" to "indicator(" to see the plots; entries and exits are skipped.', e.line);
      case "library":
        throw new PineError("Libraries can't run on their own.", e.line);
      case "input":
      case "input.int":
      case "input.float":
      case "input.bool":
      case "input.string":
      case "input.source":
      case "input.color":
      case "input.timeframe":
      case "input.symbol":
      case "input.session":
      case "input.price":
      case "input.text_area": {
        let inp = inputSite.get(key);
        if (!inp) {
          const names = ["defval", "title", "minval", "maxval", "step", "tooltip", "inline", "group"];
          const defNode = node(e, names, "defval");
          const def = f === "input.source" ? (defNode && defNode.k === "name" ? defNode.v : "close") : defNode ? ev(defNode, ctx) : null;
          const [, title, minv, maxv, step] = args(e, ctx, names);
          const opts = e.named.options ? ev(e.named.options, ctx) : undefined;
          const type: InputType =
            f === "input.int" ? "int" : f === "input.float" || f === "input.price" ? "float" : f === "input.bool" ? "bool" : f === "input.source" ? "source" : f === "input.color" ? "color" : f === "input.timeframe" ? "timeframe" : f === "input" ? (typeof def === "boolean" ? "bool" : typeof def === "number" ? (Number.isInteger(def) ? "int" : "float") : defNode && defNode.k === "name" && BUILTIN_SERIES.has(defNode.v) ? "source" : "string") : "string";
          const t = strOf(e.named.title ? ev(e.named.title, ctx) : title) || `Input ${inputSite.size + 1}`;
          let k2 = t;
          let q = 2;
          while (out.inputs.some((x) => x.key === k2)) k2 = `${t} ${q++}`;
          inp = { key: k2, title: t, type, def: type === "source" ? def : def, options: Array.isArray(opts) ? opts : undefined, min: num(minv) ?? undefined, max: num(maxv) ?? undefined, step: num(step) ?? undefined };
          inputSite.set(key, inp);
          out.inputs.push(inp);
        }
        const raw = inputVals[inp.key] ?? inp.def;
        if (inp.type === "source") {
          const nm = typeof raw === "string" && BUILTIN_SERIES.has(raw) ? raw : "close";
          return series(nm);
        }
        if (inp.type === "int") return Math.round(Number(raw));
        if (inp.type === "float") return Number(raw);
        if (inp.type === "bool") return raw === true || raw === "true";
        if (inp.type === "color" && typeof raw === "string" && raw.startsWith("#")) {
          const h = raw.slice(1);
          return `rgba(${parseInt(h.slice(0, 2), 16)},${parseInt(h.slice(2, 4), 16)},${parseInt(h.slice(4, 6), 16)},${h.length >= 8 ? +(parseInt(h.slice(6, 8), 16) / 255).toFixed(3) : 1})`;
        }
        return raw as V;
      }
      case "plot": {
        const names = ["series", "title", "color", "linewidth", "style", "trackprice", "histbase", "offset", "join", "editable", "show_last", "display"];
        const [v, title, color, lw, style, , , offv, , , , display] = args(e, ctx, names);
        const at = i + Math.round(num(offv) ?? 0);
        let id = plotSite.get(key);
        if (id === undefined) {
          const sty = strOf(style);
          const kind: PlotKind = sty.includes("histogram") ? "histogram" : sty.includes("columns") ? "columns" : sty.includes("circles") ? "circles" : sty.includes("area") ? "area" : sty.includes("step") ? "step" : sty.includes("cross") ? "cross" : "line";
          id = out.plots.length;
          plotSite.set(key, id);
          out.plots.push({ title: strOf(title) || `Plot ${id + 1}`, kind, values: new Array(n).fill(null), colors: new Array(n).fill(null), width: num(lw) ?? 1, color: colorOf(color, "rgba(33,150,243,1)") ?? "rgba(33,150,243,1)" });
          if (display === "display.none") out.plots[id].width = 0;
        }
        const p = out.plots[id];
        if (at >= 0 && at < n) {
          p.values[at] = num(v);
          p.colors[at] = color === undefined ? p.color : colorOf(color, p.color);
        }
        return { plot: id };
      }
      case "hline": {
        let id = hlineSite.get(key);
        if (id === undefined) {
          const [price, title, color, ls] = args(e, ctx, ["price", "title", "color", "linestyle", "linewidth"]);
          id = out.hlines.length;
          hlineSite.set(key, id);
          const s = strOf(ls);
          out.hlines.push({ price: num(price) ?? 0, title: strOf(title), color: colorOf(color, "rgba(120,123,134,1)") ?? "rgba(120,123,134,1)", style: s.includes("solid") ? "solid" : s.includes("dotted") ? "dotted" : "dashed" });
        }
        return { hline: id };
      }
      case "plotshape":
      case "plotchar":
      case "plotarrow": {
        if (f === "plotarrow") {
          const [v, , cu, cd] = args(e, ctx, ["series", "title", "colorup", "colordown"]);
          const x = num(v);
          if (x !== null && x !== 0) out.shapes.push({ i, pos: x > 0 ? "below" : "above", shape: x > 0 ? "arrowUp" : "arrowDown", color: x > 0 ? (colorOf(cu, "rgba(46,214,160,1)") ?? "") : (colorOf(cd, "rgba(255,92,114,1)") ?? "") });
          return null;
        }
        const names = f === "plotshape" ? ["series", "title", "style", "location", "color", "offset", "text", "textcolor", "editable", "size"] : ["series", "title", "char", "location", "color", "offset", "text", "textcolor", "editable", "size"];
        const [v, , style, loc, color, offv, text] = args(e, ctx, names);
        const at = i + Math.round(num(offv) ?? 0);
        if (truthy(v) && at >= 0 && at < n) {
          const l = strOf(loc);
          const s = strOf(style);
          const pos = l.includes("below") || l.includes("bottom") ? "below" : l.includes("abs") ? "in" : "above";
          const shape = f === "plotchar" ? "circle" : s.includes("up") ? "arrowUp" : s.includes("down") ? "arrowDown" : s.includes("square") || s.includes("diamond") || s.includes("cross") || s.includes("x") ? "square" : s.includes("circle") ? "circle" : s.includes("label") ? (pos === "below" ? "arrowUp" : "arrowDown") : pos === "below" ? "arrowUp" : "arrowDown";
          out.shapes.push({ i: at, pos, shape, color: colorOf(color, "rgba(33,150,243,1)") ?? "rgba(33,150,243,1)", text: (f === "plotchar" ? strOf(style) + (text ? ` ${strOf(text)}` : "") : strOf(text)) || undefined });
        }
        return null;
      }
      case "bgcolor": {
        const [c] = args(e, ctx, ["color"]);
        out.bg ??= new Array(n).fill(null);
        out.bg[i] = colorOf(c, "") || null;
        return null;
      }
      case "barcolor": {
        const [c] = args(e, ctx, ["color"]);
        out.barColors ??= new Array(n).fill(null);
        out.barColors[i] = colorOf(c, "") || null;
        return null;
      }
      case "fill":
        warn("fill() between plots is not drawn yet; the plots themselves are.");
        return null;
      case "alertcondition": {
        const [c, title, msg] = args(e, ctx, ["condition", "title", "message"]);
        let a = alertSite.get(key);
        if (!a) {
          a = { title: strOf(title) || "Alert", message: strOf(msg), firedLast: false };
          alertSite.set(key, a);
          out.alerts.push(a);
        }
        if (i === n - 1) a.firedLast = truthy(c);
        return null;
      }
      case "alert":
        return null;
      case "na": return isNa(args(e, ctx, ["x"])[0]);
      case "nz": {
        const [x, r] = args(e, ctx, ["source", "replacement"]);
        return isNa(x) ? (r ?? 0) : x;
      }
      case "fixnan": {
        const [x] = args(e, ctx, ["source"]);
        const s = st(key);
        if (!isNa(x)) s.v = x;
        return (s.v as V) ?? null;
      }
      case "int": {
        const x = num(args(e, ctx, ["x"])[0]);
        return x === null ? null : Math.trunc(x);
      }
      case "float": return num(args(e, ctx, ["x"])[0]);
      case "bool": return truthy(args(e, ctx, ["x"])[0]);
      case "color.new": {
        const [c, tr] = args(e, ctx, ["color", "transp"]);
        if (typeof c !== "string") return null;
        const [r, g, b] = parseRgba(c);
        return `rgba(${r},${g},${b},${+(1 - (num(tr) ?? 0) / 100).toFixed(3)})`;
      }
      case "color.rgb": {
        const [r, g, b, tr] = args(e, ctx, ["red", "green", "blue", "transp"]);
        return `rgba(${num(r) ?? 0},${num(g) ?? 0},${num(b) ?? 0},${+(1 - (num(tr) ?? 0) / 100).toFixed(3)})`;
      }
      case "color.from_gradient": {
        const [v, lo, hi, c1, c2] = args(e, ctx, ["value", "bottom_value", "top_value", "bottom_color", "top_color"]);
        const x = num(v), a = num(lo), b = num(hi);
        if (x === null || a === null || b === null || typeof c1 !== "string" || typeof c2 !== "string") return null;
        const k = Math.max(0, Math.min(1, (x - a) / (b - a || 1)));
        const p = parseRgba(c1), q = parseRgba(c2);
        return `rgba(${p.map((y, j) => (j < 3 ? Math.round(y + (q[j] - y) * k) : +(y + (q[j] - y) * k).toFixed(3))).join(",")})`;
      }
      case "str.tostring":
      case "tostring": {
        const [x, fm] = args(e, ctx, ["value", "format"]);
        if (isNa(x)) return "NaN";
        if (typeof x === "number") {
          const s = strOf(fm);
          const m = /#\.(#+|0+)/.exec(s);
          if (m) return x.toFixed(m[1].length);
          if (s.includes("percent")) return `${x.toFixed(2)}%`;
          return String(+x.toFixed(8));
        }
        return String(x);
      }
      case "str.format": {
        const vals = e.args.map((x) => ev(x, ctx));
        return String(vals[0] ?? "").replace(/\{(\d+)[^}]*\}/g, (_, k) => strOf(vals[+k + 1]));
      }
      case "str.length": return strOf(args(e, ctx, ["string"])[0]).length;
      case "str.contains": {
        const [a, b] = args(e, ctx, ["source", "str"]);
        return strOf(a).includes(strOf(b));
      }
      case "request.security":
      case "request.security_lower_tf":
        throw new PineError("request.security (data from another timeframe or coin) is not supported here yet.", e.line);
    }
    if (f.startsWith("math.")) {
      const vals = e.args.map((x) => num(ev(x, ctx)));
      const x = vals[0];
      const m = f.slice(5);
      if (m === "max" || m === "min") {
        if (vals.some((v) => v === null)) return null;
        return m === "max" ? Math.max(...(vals as number[])) : Math.min(...(vals as number[]));
      }
      if (m === "avg") return vals.some((v) => v === null) ? null : (vals as number[]).reduce((a, b) => a + b, 0) / vals.length;
      if (m === "sum") {
        const len = Math.round(vals[1] ?? (e.named.length ? (num(ev(e.named.length, ctx)) ?? 1) : 1));
        return sumF(st(key), x, len);
      }
      if (x === null) return null;
      switch (m) {
        case "abs": return Math.abs(x);
        case "round": {
          const pr = vals[1];
          if (pr !== null && pr !== undefined) return Math.round(x * 10 ** pr) / 10 ** pr;
          return Math.round(x);
        }
        case "floor": return Math.floor(x);
        case "ceil": return Math.ceil(x);
        case "sqrt": return x < 0 ? null : Math.sqrt(x);
        case "pow": return vals[1] === null ? null : x ** (vals[1] as number);
        case "log": return x <= 0 ? null : Math.log(x);
        case "log10": return x <= 0 ? null : Math.log10(x);
        case "exp": return Math.exp(x);
        case "sign": return Math.sign(x);
        case "sin": return Math.sin(x);
        case "cos": return Math.cos(x);
        case "tan": return Math.tan(x);
        case "asin": return Math.asin(x);
        case "acos": return Math.acos(x);
        case "atan": return Math.atan(x);
        case "todegrees": return (x * 180) / Math.PI;
        case "toradians": return (x * Math.PI) / 180;
        case "round_to_mintick": {
          const mt = constName("syminfo.mintick") as number;
          return Math.round(x / mt) * mt;
        }
      }
      throw new PineError(`${f} is not available yet.`, e.line);
    }
    if (f.startsWith("array.")) {
      const m = f.slice(6);
      const vals = e.args.map((x) => ev(x, ctx));
      const a = vals[0] as V[];
      if (m.startsWith("new")) {
        const size = num(vals[0]) ?? 0;
        return new Array(Math.max(0, Math.min(100000, size))).fill(vals[1] ?? null);
      }
      if (m === "from") return vals;
      if (!Array.isArray(a)) return null;
      switch (m) {
        case "push": a.push(vals[1]); return null;
        case "unshift": a.unshift(vals[1]); return null;
        case "pop": return a.pop() ?? null;
        case "shift": return a.shift() ?? null;
        case "get": return a[Math.round(num(vals[1]) ?? 0)] ?? null;
        case "set": a[Math.round(num(vals[1]) ?? 0)] = vals[2]; return null;
        case "size": return a.length;
        case "clear": a.length = 0; return null;
        case "sum": return (a.map(num).filter((x) => x !== null) as number[]).reduce((p, q) => p + q, 0);
        case "avg": {
          const xs = a.map(num).filter((x) => x !== null) as number[];
          return xs.length ? xs.reduce((p, q) => p + q, 0) / xs.length : null;
        }
        case "max": return Math.max(...(a.map(num).filter((x) => x !== null) as number[]));
        case "min": return Math.min(...(a.map(num).filter((x) => x !== null) as number[]));
        case "first": return a[0] ?? null;
        case "last": return a[a.length - 1] ?? null;
        case "includes": return a.includes(vals[1]);
        case "remove": return a.splice(Math.round(num(vals[1]) ?? 0), 1)[0] ?? null;
        case "copy": return [...a];
      }
      throw new PineError(`${f} is not available yet.`, e.line);
    }
    const ns = f.split(".")[0];
    if (["label", "line", "box", "table", "linefill", "polyline", "chart", "runtime", "log"].includes(ns)) {
      if (f === "runtime.error") throw new PineError(strOf(args(e, ctx, ["message"])[0]) || "runtime.error", e.line);
      warn(`${ns}.* drawings are skipped here (labels, lines, boxes and tables are not drawn yet).`);
      for (const x of e.args) ev(x, ctx);
      return null;
    }
    if (ns === "strategy") {
      warn("strategy.* orders are skipped.");
      return null;
    }
    throw new PineError(`${f}() is not available yet.`, e.line);
  };

  const exec = (s: Stmt, ctx: string[]): V => {
    switch (s.k) {
      case "decl": {
        const slot = declare(ctx, s.name, s.isVar);
        if (s.isVar) {
          if (!slot.init) {
            slot.cur = ev(s.e, ctx);
            slot.init = true;
          }
        } else slot.cur = ev(s.e, ctx);
        return slot.cur;
      }
      case "assign": {
        const slot = lookup(ctx, s.name);
        if (!slot) throw new PineError(`"${s.name}" must be declared with = before it can be changed with ${s.op}.`, s.line);
        const v = ev(s.e, ctx);
        if (s.op === ":=") slot.cur = v;
        else {
          const a = num(slot.cur), b = num(v);
          slot.cur = a === null || b === null ? null : s.op === "+=" ? a + b : s.op === "-=" ? a - b : s.op === "*=" ? a * b : b === 0 ? null : a / b;
        }
        return slot.cur;
      }
      case "tuple": {
        const v = ev(s.e, ctx);
        const arr = Array.isArray(v) ? v : [];
        s.names.forEach((nm, k) => {
          if (nm === "_") return;
          const slot = lookup(ctx, nm) ?? declare(ctx, nm, false);
          slot.cur = arr[k] ?? null;
        });
        return v;
      }
      case "expr": return ev(s.e, ctx);
      case "if": {
        if (truthy(ev(s.c, ctx))) return execBlock(s.a, ctx);
        return s.b ? execBlock(s.b, ctx) : null;
      }
      case "for": {
        const from = num(ev(s.from, ctx)) ?? 0, to = num(ev(s.to, ctx)) ?? 0;
        const step = Math.abs(s.by ? (num(ev(s.by, ctx)) ?? 1) : 1) * (to >= from ? 1 : -1);
        const slot = declare(ctx, s.v, false);
        let last: V = null;
        let guard = 0;
        for (let k = from; step > 0 ? k <= to : k >= to; k += step) {
          if (++guard > 5000) throw new PineError("This loop runs more than 5,000 times per candle.", s.line);
          slot.cur = k;
          try {
            last = execBlock(s.body, ctx);
          } catch (x) {
            if (x instanceof Brk) break;
            if (x instanceof Cont) continue;
            throw x;
          }
        }
        return last;
      }
      case "while": {
        let guard = 0;
        let last: V = null;
        while (truthy(ev(s.c, ctx))) {
          if (++guard > 5000) throw new PineError("This loop runs more than 5,000 times per candle.", s.line);
          try {
            last = execBlock(s.body, ctx);
          } catch (x) {
            if (x instanceof Brk) break;
            if (x instanceof Cont) continue;
            throw x;
          }
        }
        return last;
      }
      case "break": throw new Brk();
      case "continue": throw new Cont();
      case "fn":
        fns.set(s.name, { params: s.params, body: s.body });
        return null;
    }
  };
  const execBlock = (b: Stmt[], ctx: string[]): V => {
    let last: V = null;
    for (const s of b) last = exec(s, ctx);
    return last;
  };

  // function definitions are known before the first candle
  for (const s of prog) if (s.k === "fn") fns.set(s.name, { params: s.params, body: s.body });

  for (i = 0; i < n; i++) {
    for (const s of allSlots) if (!s.isVar) s.cur = null;
    try {
      for (const s of prog) if (s.k !== "fn") exec(s, []);
    } catch (x) {
      if (x instanceof PineError) throw x;
      if (x instanceof Brk || x instanceof Cont) throw new PineError("break / continue can only be used inside a loop.", 0);
      throw new PineError((x as Error).message ?? String(x), 0);
    }
    for (const s of allSlots) s.hist[i] = s.cur;
  }
  out.ms = Math.round((typeof performance !== "undefined" ? performance.now() : Date.now()) - t0);
  return out;
}
