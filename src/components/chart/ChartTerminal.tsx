"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { createChart, CrosshairMode, type IChartApi, type ISeriesApi, type SeriesType, type UTCTimestamp, type Time } from "lightweight-charts";
import type { Candle, ModeId, Tf } from "@/lib/engine/types";
import { TF_MS } from "@/lib/engine/types";
import { defaultModeForTf, MODES, modeById } from "@/lib/engine/modes";
import { fetchCandles, streamKline, type Source } from "@/lib/market";
import { coinBySym } from "@/lib/coins";
import { fmt, prec } from "@/lib/format";
import { useApp } from "../AppProvider";
import { strategySvg } from "./overlay";
import { COLORS, ICON, shapeSvg, TOOLS, type Drawing, type Pt, type ToolId } from "./drawings";
import { useStrategy, type Sides } from "./useStrategy";
import StrategyForm from "../StrategyForm";
import { cleanSettings, SCRIPT_DEFAULTS, type StratSettings } from "@/lib/stratSettings";
import SidePanel from "./SidePanel";
import SymbolModal from "./SymbolModal";
import AlertModal from "./AlertModal";

const TFS: Tf[] = ["1m", "3m", "5m", "15m", "30m", "1h", "2h", "4h", "6h", "12h", "1d", "1w", "1M"];
const TF_LABEL: Partial<Record<Tf, string>> = { "1d": "1D", "1w": "1W", "1M": "1M" };
const C = { bg: "#0B140F", grid: "#14201A", up: "#A8E26F", dn: "#E2705A", gold: "#D4F27A" };
const IND: [keyof Ind, string][] = [
  ["db", "Daily Break signals and levels"],
  ["hist", "Show all past Daily Break setups"],
  ["ema20", "EMA 20"],
  ["ema50", "EMA 50"],
  ["ema200", "EMA 200"],
  ["bb", "Bollinger Bands"],
  ["vwap", "VWAP"],
  ["vol", "Volume"],
];
interface Ind {
  db: boolean;
  hist: boolean;
  ema20: boolean;
  ema50: boolean;
  ema200: boolean;
  bb: boolean;
  vwap: boolean;
  vol: boolean;
}
type CType = "candles" | "hollow" | "bars" | "line" | "area";

const load = <T,>(k: string, d: T): T => {
  try {
    const v = localStorage.getItem(k);
    return v ? (JSON.parse(v) as T) : d;
  } catch {
    return d;
  }
};
const save = (k: string, v: unknown) => {
  try {
    localStorage.setItem(k, JSON.stringify(v));
  } catch {
    /* private mode */
  }
};

// show chart times in the visitor's own time zone
const tzShift = () => -new Date().getTimezoneOffset() * 60;

export default function ChartTerminal({ initialSym, initialMode }: { initialSym?: string; initialMode?: string }) {
  const { prices, access, session, testMode, toast } = useApp();
  const [sym, setSym] = useState(initialSym || "ETHUSDT");
  const [tf, setTf] = useState<Tf>("1h");
  const [ctype, setCtype] = useState<CType>("candles");
  const [ind, setInd] = useState<Ind>({ db: true, hist: false, ema20: true, ema50: true, ema200: false, bb: false, vwap: false, vol: true });
  const [modeId, setModeId] = useState<ModeId>((MODES.find((m) => m.id === initialMode)?.id as ModeId) ?? "D-1h");
  const [modeAuto, setModeAuto] = useState(!initialMode);
  const [indOpen, setIndOpen] = useState(false);
  const [symOpen, setSymOpen] = useState<null | "chart" | "wl">(null);
  const [alertOpen, setAlertOpen] = useState(false);
  const [src, setSrc] = useState<Source | null>(null);
  const [msg, setMsg] = useState<string | null>("Loading chart…");
  const [legendBar, setLegendBar] = useState<Candle | null>(null);
  const [tool, setTool] = useState<ToolId>("cursor");
  const [color, setColor] = useState(COLORS[0]);
  const [magnet, setMagnet] = useState(false);
  const [hideD, setHideD] = useState(false);
  const [sel, setSel] = useState(-1);
  const [drawings, setDrawings] = useState<Record<string, Drawing[]>>({});
  const [textAt, setTextAt] = useState<{ x: number; y: number; pt: Pt } | null>(null);
  const [textVal, setTextVal] = useState("");
  const [ver, setVer] = useState(0);
  const [lastPrice, setLastPrice] = useState<number | null>(null);

  const box = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const chart = useRef<IChartApi | null>(null);
  const main = useRef<ISeriesApi<SeriesType> | null>(null);
  const volS = useRef<ISeriesApi<"Histogram"> | null>(null);
  const extra = useRef<ISeriesApi<"Line">[]>([]);
  const bars = useRef<Candle[]>([]);
  const draft = useRef<Drawing | null>(null);
  const dirty = useRef(true);

  // saved preferences
  useEffect(() => {
    setDrawings(load("db.drawings", {}));
    const p = load<{ tf?: Tf; ctype?: CType; ind?: Ind; sym?: string }>("db.chart", {});
    if (p.tf) setTf(p.tf);
    if (p.ctype) setCtype(p.ctype);
    if (p.ind) setInd((x) => ({ ...x, ...p.ind }));
    if (p.sym && !initialSym) setSym(p.sym);
  }, [initialSym]);
  useEffect(() => save("db.chart", { tf, ctype, ind, sym }), [tf, ctype, ind, sym]);
  useEffect(() => {
    if (modeAuto) setModeId(defaultModeForTf(tf));
  }, [tf, modeAuto]);

  // the script's Setup / Confirmation inputs, saved in this browser
  const [settings, setSettingsS] = useState<StratSettings>({ ...SCRIPT_DEFAULTS, longs: true });
  const [setOpen, setSetOpen] = useState(false);
  useEffect(() => {
    try {
      const raw = localStorage.getItem("db.strat");
      if (raw) setSettingsS(cleanSettings(JSON.parse(raw)));
      else {
        const v = localStorage.getItem("db.sides");
        if (v === "short" || v === "long") setSettingsS((x) => ({ ...x, shorts: v === "short", longs: v === "long" }));
      }
    } catch {
      /* defaults */
    }
  }, []);
  const setSettings = (v: StratSettings) => {
    const c = cleanSettings(v);
    setSettingsS(c);
    localStorage.setItem("db.strat", JSON.stringify(c));
  };
  const sides: Sides = settings.shorts && settings.longs ? "both" : settings.longs ? "long" : "short";
  const setSides = (v: Sides) => setSettings({ ...settings, shorts: v !== "long", longs: v !== "short" });
  const strat = useStrategy(sym, access && ind.db, prices[sym] ?? lastPrice, settings, modeId, tf);
  const result = strat.chart ?? strat.results[modeId] ?? null;
  const dl = useMemo(() => drawings[sym] ?? [], [drawings, sym]);
  const setDl = useCallback(
    (f: (d: Drawing[]) => Drawing[]) =>
      setDrawings((all) => {
        const next = { ...all, [sym]: f(all[sym] ?? []) };
        save("db.drawings", next);
        return next;
      }),
    [sym],
  );

  // ---------- chart ----------
  useEffect(() => {
    const el = box.current!;
    const ch = createChart(el, {
      autoSize: true,
      layout: { background: { color: C.bg }, textColor: "#9DAE9F", fontFamily: "Inter, sans-serif", fontSize: 12 },
      grid: { vertLines: { color: C.grid }, horzLines: { color: C.grid } },
      crosshair: { mode: CrosshairMode.Normal, vertLine: { color: "#4E6A26", labelBackgroundColor: "#33461E" }, horzLine: { color: "#4E6A26", labelBackgroundColor: "#33461E" } },
      rightPriceScale: { borderColor: "#22322A" },
      timeScale: { borderColor: "#22322A", timeVisible: true, rightOffset: 8 },
    });
    chart.current = ch;
    ch.timeScale().subscribeVisibleLogicalRangeChange(() => (dirty.current = true));
    ch.subscribeCrosshairMove((p) => {
      if (!p.time) return setLegendBar(null);
      const t = ((p.time as number) - tzShift()) * 1000;
      setLegendBar(bars.current.find((b) => b.t === t) ?? null);
    });
    return () => {
      ch.remove();
      chart.current = null;
    };
  }, []);

  const shape = useCallback(
    (b: Candle) => {
      const time = (b.t / 1000 + tzShift()) as UTCTimestamp;
      return ctype === "line" || ctype === "area" ? { time, value: b.c } : { time, open: b.o, high: b.h, low: b.l, close: b.c };
    },
    [ctype],
  );

  const drawSeries = useCallback(() => {
    const ch = chart.current;
    if (!ch) return;
    [main.current, volS.current, ...extra.current].forEach((s) => s && ch.removeSeries(s));
    extra.current = [];
    volS.current = null;
    const data = bars.current;
    if (!data.length) return;
    const p = prec(data[data.length - 1].c);
    const pf = { type: "price" as const, precision: p, minMove: 1 / 10 ** p };
    if (ctype === "candles") main.current = ch.addCandlestickSeries({ upColor: C.up, downColor: C.dn, borderUpColor: C.up, borderDownColor: C.dn, wickUpColor: C.up, wickDownColor: C.dn, priceFormat: pf });
    else if (ctype === "hollow") main.current = ch.addCandlestickSeries({ upColor: "rgba(0,0,0,0)", downColor: C.dn, borderUpColor: C.up, borderDownColor: C.dn, wickUpColor: C.up, wickDownColor: C.dn, priceFormat: pf });
    else if (ctype === "bars") main.current = ch.addBarSeries({ upColor: C.up, downColor: C.dn, priceFormat: pf });
    else if (ctype === "line") main.current = ch.addLineSeries({ color: C.gold, lineWidth: 2, priceFormat: pf });
    else main.current = ch.addAreaSeries({ lineColor: C.gold, topColor: "rgba(212,242,122,.28)", bottomColor: "rgba(212,242,122,0)", lineWidth: 2, priceFormat: pf });
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    main.current.setData(data.map(shape) as any);
    if (ind.vol) {
      volS.current = ch.addHistogramSeries({ priceFormat: { type: "volume" }, priceScaleId: "", lastValueVisible: false, priceLineVisible: false });
      volS.current.priceScale().applyOptions({ scaleMargins: { top: 0.82, bottom: 0 } });
      volS.current.setData(data.map((b) => ({ time: (b.t / 1000 + tzShift()) as UTCTimestamp, value: b.v, color: b.c >= b.o ? "rgba(168,226,111,.35)" : "rgba(226,112,90,.35)" })));
    }
    const line = (d: { time: Time; value: number }[], color: string, w = 1, st = 0) => {
      const s = ch.addLineSeries({ color, lineWidth: w as 1, lineStyle: st, lastValueVisible: false, priceLineVisible: false, crosshairMarkerVisible: false });
      s.setData(d);
      extra.current.push(s);
    };
    const T = (b: Candle) => (b.t / 1000 + tzShift()) as UTCTimestamp;
    const ema = (n: number) => {
      const k = 2 / (n + 1);
      let e = data[0].c;
      return data.map((b) => ((e = b.c * k + e * (1 - k)), { time: T(b), value: e }));
    };
    if (ind.ema20) line(ema(20), "#E4FA9C");
    if (ind.ema50) line(ema(50), "#7FA8E8");
    if (ind.ema200) line(ema(200), "#B58BD9", 2);
    if (ind.bb) {
      const u: { time: Time; value: number }[] = [], m: typeof u = [], l: typeof u = [];
      data.forEach((b, i) => {
        if (i < 19) return;
        const w = data.slice(i - 19, i + 1).map((x) => x.c);
        const a = w.reduce((x, y) => x + y) / 20;
        const sd = Math.sqrt(w.reduce((x, y) => x + (y - a) ** 2, 0) / 20);
        m.push({ time: T(b), value: a });
        u.push({ time: T(b), value: a + 2 * sd });
        l.push({ time: T(b), value: a - 2 * sd });
      });
      line(u, "rgba(238,243,230,.45)");
      line(m, "rgba(238,243,230,.3)", 1, 2);
      line(l, "rgba(238,243,230,.45)");
    }
    if (ind.vwap) {
      let pv = 0, v = 0, day = -1;
      line(
        data.map((b) => {
          const d = Math.floor(b.t / 86_400_000);
          if (d !== day) {
            day = d;
            pv = 0;
            v = 0;
          }
          pv += ((b.h + b.l + b.c) / 3) * b.v;
          v += b.v;
          return { time: T(b), value: v ? pv / v : b.c };
        }),
        "#D98FB5",
        2,
      );
    }
    dirty.current = true;
  }, [ctype, ind, shape]);

  const resetView = useCallback(() => {
    const n = bars.current.length;
    chart.current?.timeScale().setVisibleLogicalRange({ from: n - 150, to: n + 10 });
  }, []);

  // load candles + live stream when coin or timeframe changes
  useEffect(() => {
    let dead = false;
    let stop = () => {};
    setMsg("Loading chart…");
    fetchCandles(sym, tf, tf === "1M" ? 200 : 1000)
      .then(({ candles, source }) => {
        if (dead) return;
        setSrc(source);
        bars.current = candles;
        setLastPrice(candles[candles.length - 1]?.c ?? null);
        setMsg(null);
        drawSeries();
        resetView();
        stop = streamKline(sym, tf, (c) => {
          const b = bars.current;
          const last = b[b.length - 1];
          if (!last) return;
          if (c.t === last.t) b[b.length - 1] = c;
          else if (c.t > last.t) b.push(c);
          else return;
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          main.current?.update(shape(c) as any);
          volS.current?.update({ time: (c.t / 1000 + tzShift()) as UTCTimestamp, value: c.v, color: c.c >= c.o ? "rgba(168,226,111,.35)" : "rgba(226,112,90,.35)" });
          setLastPrice(c.c);
          dirty.current = true;
        });
      })
      .catch((e) => !dead && setMsg(`Could not load prices for ${sym}: ${e instanceof Error ? e.message : e}. Try another coin or reload.`));
    return () => {
      dead = true;
      stop();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sym, tf]);

  useEffect(() => {
    drawSeries();
  }, [drawSeries]);

  // ---------- coordinates ----------
  const tfMs = TF_MS[tf];
  const timeToLogical = useCallback(
    (t: number): number | null => {
      const b = bars.current;
      if (!b.length) return null;
      if (t < b[0].t) return (t - b[0].t) / tfMs;
      let lo = 0, hi = b.length - 1;
      while (lo < hi) {
        const mid = (lo + hi + 1) >> 1;
        if (b[mid].t <= t) lo = mid;
        else hi = mid - 1;
      }
      const next = b[lo + 1];
      const span = next ? next.t - b[lo].t : tfMs;
      return lo + (t - b[lo].t) / span;
    },
    [tfMs],
  );
  const logicalToTime = useCallback(
    (l: number) => {
      const b = bars.current;
      const i = Math.floor(l);
      if (i < 0) return b[0].t + l * tfMs;
      if (i >= b.length - 1) return b[b.length - 1].t + (l - (b.length - 1)) * tfMs;
      return b[i].t + (l - i) * (b[i + 1].t - b[i].t);
    },
    [tfMs],
  );
  const X = useCallback(
    (t: number) => {
      const l = timeToLogical(t);
      if (l === null || !chart.current) return null;
      const x = chart.current.timeScale().logicalToCoordinate(l as never);
      return x === null ? null : (x as number);
    },
    [timeToLogical],
  );
  const Y = useCallback((p: number) => {
    const y = main.current?.priceToCoordinate(p);
    return y === null || y === undefined ? null : (y as number);
  }, []);

  // ---------- overlay render loop ----------
  const renderState = useRef({ result, dl, sel, hideD, ind, access, price: lastPrice });
  renderState.current = { result, dl, sel, hideD, ind, access, price: prices[sym] ?? lastPrice };
  useEffect(() => {
    dirty.current = true;
  }, [result, dl, sel, hideD, ind, access, ver]);

  useEffect(() => {
    let raf = 0;
    let sig = "";
    const loop = () => {
      const svg = svgRef.current;
      const ch = chart.current;
      const ms = main.current;
      if (svg && ch && ms && bars.current.length) {
        const ts = ch.timeScale();
        const ref = bars.current[bars.current.length - 1].c;
        const s = [ts.logicalToCoordinate(0 as never), ts.logicalToCoordinate(100 as never), ms.priceToCoordinate(ref), ms.priceToCoordinate(ref * 1.01), svg.clientWidth, svg.clientHeight].join("|");
        if (s !== sig || dirty.current) {
          sig = s;
          dirty.current = false;
          const st = renderState.current;
          const W = svg.clientWidth, H = svg.clientHeight;
          let html = "";
          if (st.result && st.ind.db && st.access) {
            html += strategySvg({ X, Y, W, lastT: bars.current[bars.current.length - 1].t, tfMs, price: st.price }, st.result, st.ind.hist);
          }
          if (!st.hideD) {
            html += st.dl.map((d, i) => shapeSvg(d, i, st.sel, X, Y, W, H)).join("");
            if (draft.current) html += shapeSvg(draft.current, -1, -1, X, Y, W, H);
          }
          svg.innerHTML = html;
        }
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [X, Y, tfMs]);

  // ---------- drawing ----------
  const toPt = (e: React.PointerEvent): Pt | null => {
    const svg = svgRef.current!;
    const r = svg.getBoundingClientRect();
    const x = e.clientX - r.left, y = e.clientY - r.top;
    const l = chart.current?.timeScale().coordinateToLogical(x);
    const p0 = main.current?.coordinateToPrice(y);
    if (l === null || l === undefined || p0 === null || p0 === undefined) return null;
    let p = p0 as number;
    let li = l as number;
    if (magnet) {
      const i = Math.max(0, Math.min(bars.current.length - 1, Math.round(li)));
      const b = bars.current[i];
      const target = p;
      p = [b.o, b.h, b.l, b.c].reduce((a, c) => (Math.abs(c - target) < Math.abs(a - target) ? c : a));
      li = i;
    }
    return { t: logicalToTime(li), p };
  };
  const onDown = (e: React.PointerEvent<SVGSVGElement>) => {
    const g = (e.target as Element).closest("[data-i]");
    if (tool === "cursor") {
      setSel(g ? +(g.getAttribute("data-i") ?? -1) : -1);
      return;
    }
    const pt = toPt(e);
    if (!pt) return;
    e.preventDefault();
    if (tool === "hline" || tool === "vline") {
      setDl((d) => [...d, { t: tool, a: pt, b: pt, c: color }]);
      setTool("cursor");
      return;
    }
    if (tool === "text") {
      const r = svgRef.current!.getBoundingClientRect();
      setTextAt({ x: Math.min(e.clientX - r.left, r.width - 260), y: e.clientY - r.top, pt });
      setTextVal("");
      setTool("cursor");
      return;
    }
    draft.current = { t: tool, a: pt, b: pt, c: color };
    svgRef.current!.setPointerCapture(e.pointerId);
  };
  const onMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!draft.current) return;
    const pt = toPt(e);
    if (pt) {
      draft.current.b = pt;
      dirty.current = true;
    }
  };
  const onUp = () => {
    const d = draft.current;
    if (!d) return;
    draft.current = null;
    const xa = X(d.a.t), xb = X(d.b!.t), ya = Y(d.a.p), yb = Y(d.b!.p);
    if (xa !== null && xb !== null && ya !== null && yb !== null && Math.abs(xa - xb) + Math.abs(ya - yb) > 4) {
      setDl((all) => [...all, d]);
      setSel(dl.length);
    }
    setVer((v) => v + 1);
    setTool("cursor");
  };
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if ((e.key === "Delete" || e.key === "Backspace") && sel >= 0 && !/INPUT|TEXTAREA|SELECT/.test((document.activeElement as HTMLElement)?.tagName)) {
        setDl((d) => d.filter((_, i) => i !== sel));
        setSel(-1);
      }
      if (e.key === "Escape") setTool("cursor");
    };
    document.addEventListener("keydown", k);
    return () => document.removeEventListener("keydown", k);
  }, [sel, setDl]);

  const legend = legendBar ?? bars.current[bars.current.length - 1] ?? null;
  const ch = legend ? (legend.c / legend.o - 1) * 100 : 0;
  const coin = coinBySym(sym);
  const btn = (id: string, label: string, pressed?: boolean, onClick?: () => void) => (
    <button key={id} aria-label={label} title={label} aria-pressed={pressed} onClick={onClick} dangerouslySetInnerHTML={{ __html: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${ICON[id]}</svg>` }} />
  );

  return (
    <div className="term">
      <div className="tools" role="toolbar" aria-label="Drawing tools">
        {TOOLS.map(([id, l]) => btn(id, l, tool === id, () => setTool(id)))}
        <hr />
        <button
          aria-label="Drawing colour"
          title="Drawing colour"
          onClick={() => {
            const c = COLORS[(COLORS.indexOf(color) + 1) % COLORS.length];
            setColor(c);
            if (sel >= 0) setDl((d) => d.map((x, i) => (i === sel ? { ...x, c } : x)));
          }}
        >
          <span style={{ width: 18, height: 18, borderRadius: "50%", background: color, border: "2px solid #08100B", boxShadow: "0 0 0 1px #555" }} />
        </button>
        {btn("magnet", "Magnet: snap to candle prices", magnet, () => setMagnet(!magnet))}
        {btn("eye", "Hide drawings", hideD, () => setHideD(!hideD))}
        {btn("undo", "Undo last drawing", undefined, () => {
          setDl((d) => d.slice(0, -1));
          setSel(-1);
        })}
        {btn("trash", "Delete selected, or all if none selected", undefined, () => {
          setDl((d) => (sel >= 0 ? d.filter((_, i) => i !== sel) : []));
          setSel(-1);
        })}
      </div>
      <div className="ccol">
        <div className="ctop">
          <button className="symbtn" aria-haspopup="dialog" onClick={() => setSymOpen("chart")}>
            <span>{sym}</span>
            <span className="mut" style={{ fontWeight: 500, fontSize: 12 }}>Perp</span>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><circle cx="11" cy="11" r="6" /><path d="M20 20l-4-4" /></svg>
          </button>
          <div className="tfs" role="group" aria-label="Timeframe">
            {TFS.map((t) => (
              <button key={t} aria-pressed={t === tf} onClick={() => setTf(t)}>
                {TF_LABEL[t] ?? t}
              </button>
            ))}
          </div>
          <select className="f" aria-label="Chart type" value={ctype} onChange={(e) => setCtype(e.target.value as CType)} style={{ width: "auto", minHeight: 36, fontSize: 14, padding: "4px 8px" }}>
            <option value="candles">Candles</option>
            <option value="hollow">Hollow candles</option>
            <option value="bars">Bars</option>
            <option value="line">Line</option>
            <option value="area">Area</option>
          </select>
          <div style={{ position: "relative" }}>
            <button className="btn sm" aria-expanded={indOpen} onClick={() => setIndOpen(!indOpen)}>Indicators</button>
            {indOpen && (
              <div className="pop" style={{ top: 40, left: 0, width: 270 }} onMouseLeave={() => setIndOpen(false)}>
                {IND.map(([k, n]) => (
                  <label className="chk" key={k}>
                    <input type="checkbox" checked={ind[k]} onChange={(e) => setInd({ ...ind, [k]: e.target.checked })} /> {n}
                  </label>
                ))}
              </div>
            )}
          </div>
          {access && (
            <div style={{ position: "relative" }}>
              <button className="btn sm" aria-expanded={setOpen} onClick={() => setSetOpen(!setOpen)} title="Daily Break settings, the same inputs as your TradingView script">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 00.3 1.8l.1.1a2 2 0 11-2.8 2.8l-.1-.1a1.7 1.7 0 00-1.8-.3 1.7 1.7 0 00-1 1.5V21a2 2 0 11-4 0v-.1a1.7 1.7 0 00-1.1-1.5 1.7 1.7 0 00-1.8.3l-.1.1a2 2 0 11-2.8-2.8l.1-.1a1.7 1.7 0 00.3-1.8 1.7 1.7 0 00-1.5-1H3a2 2 0 110-4h.1a1.7 1.7 0 001.5-1.1 1.7 1.7 0 00-.3-1.8l-.1-.1a2 2 0 112.8-2.8l.1.1a1.7 1.7 0 001.8.3H9a1.7 1.7 0 001-1.5V3a2 2 0 114 0v.1a1.7 1.7 0 001 1.5 1.7 1.7 0 001.8-.3l.1-.1a2 2 0 112.8 2.8l-.1.1a1.7 1.7 0 00-.3 1.8V9a1.7 1.7 0 001.5 1H21a2 2 0 110 4h-.1a1.7 1.7 0 00-1.5 1z" /></svg>
                Daily Break settings
              </button>
              {setOpen && (
                <div className="pop" style={{ top: 40, left: 0, width: 440, maxHeight: "70vh", overflow: "auto", padding: 14 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
                    <b>Daily Break settings</b>
                    <button className="btn sm ghost" onClick={() => setSetOpen(false)} aria-label="Close settings">✕</button>
                  </div>
                  <p className="mut" style={{ fontSize: 12.5, margin: "0 0 8px" }}>Same inputs as your TradingView script. Saved in this browser. Signals sent to members use the owner&apos;s settings.</p>
                  <StrategyForm
                    value={settings}
                    onChange={setSettings}
                    modeId={modeId}
                    setModeId={(m) => {
                      setModeId(m);
                      setModeAuto(false);
                    }}
                    hist={ind.hist}
                    setHist={(h) => setInd({ ...ind, hist: h })}
                  />
                </div>
              )}
            </div>
          )}
          <button className="btn sm" onClick={() => setAlertOpen(true)}>
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M6 16V11a6 6 0 0112 0v5l1.5 2h-15z" /></svg>Alert
          </button>
          <button className="btn sm ghost" onClick={resetView}>Reset view</button>
        </div>
        <div className="legend">
          <b>{sym} · {TF_LABEL[tf] ?? tf}</b>
          {legend && (
            <>
              <span>O <b>{fmt(legend.o)}</b></span>
              <span>H <b>{fmt(legend.h)}</b></span>
              <span>L <b>{fmt(legend.l)}</b></span>
              <span>C <b className={ch >= 0 ? "up" : "dn"}>{fmt(legend.c)}</b></span>
              <span className={ch >= 0 ? "up" : "dn"}>{ch >= 0 ? "+" : "−"}{Math.abs(ch).toFixed(2)}%</span>
            </>
          )}
          {ind.ema20 && <span style={{ color: "#E4FA9C" }}>EMA 20</span>}
          {ind.ema50 && <span style={{ color: "#7FA8E8" }}>EMA 50</span>}
          {ind.ema200 && <span style={{ color: "#B58BD9" }}>EMA 200</span>}
          {ind.bb && <span>BB 20, 2</span>}
          {ind.vwap && <span style={{ color: "#D98FB5" }}>VWAP</span>}
          {ind.db && access && <span style={{ color: "#D4F27A" }}>Daily Break · {modeById(modeId).name}{strat.loading ? " (loading…)" : ""}</span>}
        </div>
        <div className="cwrap">
          <div id="chart" ref={box} />
          {msg && <div className="cmsg">{msg}</div>}
          <svg id="draw" ref={svgRef} className={tool !== "cursor" ? "active" : ""} aria-label="Your drawings" onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} />
          {textAt && (
            <div id="txtPop" style={{ left: textAt.x, top: textAt.y }}>
              <input
                className="f"
                autoFocus
                placeholder="Your note"
                value={textVal}
                onChange={(e) => setTextVal(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    if (textVal.trim()) setDl((d) => [...d, { t: "text", a: textAt.pt, b: null, c: color, txt: textVal.trim() }]);
                    setTextAt(null);
                  }
                  if (e.key === "Escape") setTextAt(null);
                }}
                style={{ width: 180, minHeight: 36 }}
              />
              <button
                className="btn sm gold"
                onClick={() => {
                  if (textVal.trim()) setDl((d) => [...d, { t: "text", a: textAt.pt, b: null, c: color, txt: textVal.trim() }]);
                  setTextAt(null);
                }}
              >
                Add
              </button>
            </div>
          )}
        </div>
        <div className="cfoot">
          <span className="mock livebadge" style={{ paddingLeft: 0 }}>
            Live prices from {src === "mexc" ? "MEXC futures" : src === "bybit" ? "Bybit" : src === "binance-spot" ? "Binance (spot)" : "Binance futures"}. Times in your time zone.
          </span>
          <span className="mut">Pick a tool on the left, then drag on the chart. Click a drawing to select it, Delete to remove.</span>
        </div>
        {!access && (
          <div className="notice" style={{ margin: 12 }}>
            <b>Daily Break signals are hidden.</b> {session ? "Your trial has ended. Choose a plan to see entries, stops and targets on the chart." : "Start your free 1-day trial to see entries, stops and targets drawn on the chart."}{" "}
            <Link href={session ? "/pricing" : "/"}>{session ? "See plans" : "Start free trial"}</Link>
          </div>
        )}
      </div>
      <SidePanel
        sym={sym}
        coinName={coin.name}
        modeId={modeId}
        setModeId={(m) => {
          setModeId(m);
          setModeAuto(false);
        }}
        results={strat.results}
        main={result}
        loading={strat.loading}
        error={strat.error}
        price={prices[sym] ?? lastPrice}
        access={access}
        onPick={(s) => setSym(s)}
        onAdd={() => setSymOpen("wl")}
        tf={tf}
        sides={sides}
        setSides={setSides}
      />
      {symOpen && (
        <SymbolModal
          onClose={() => setSymOpen(null)}
          onPick={(s) => {
            if (symOpen === "chart") setSym(s);
            else {
              const wl = load<string[]>("db.wl", []);
              if (!wl.includes(s)) save("db.wl", [...wl, s]);
              window.dispatchEvent(new Event("db-wl"));
              toast("Added to watchlist", s);
            }
            setSymOpen(null);
          }}
        />
      )}
      {alertOpen && <AlertModal sym={sym} price={prices[sym] ?? lastPrice} onClose={() => setAlertOpen(false)} testMode={testMode} />}
    </div>
  );
}
