"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { createChart, CrosshairMode, type IChartApi, type ISeriesApi, type SeriesType, type UTCTimestamp, type Time } from "lightweight-charts";
import type { Candle, ModeId, Tf } from "@/lib/engine/types";
import { TF_MS } from "@/lib/engine/types";
import { defaultModeForTf, MODES, modeById } from "@/lib/engine/modes";
import { fetchCandles, streamKline, type Source } from "@/lib/market";
import { coinBySym } from "@/lib/coins";
import { fmt, plain, prec } from "@/lib/format";
import { useApp } from "../AppProvider";
import { strategySvg } from "./overlay";
import { applyHandle, COLORS, finishPts, ICON, migrate, newId, POINTS, shapeSvg, SVG_DEFS, toolName, type Drawing, type LineStyle, type Pt, type ToolId } from "./drawings";
import Toolbar from "./Toolbar";
import IndPane from "./IndPane";
import PineEditor from "./PineEditor";
import IndicatorsTab from "./IndicatorsTab";
import { clearPine, drawPine, type Drawn } from "./pineRender";
import { PineError, runPine, type RunOut } from "@/lib/pine/run";
import { builtinByKey } from "@/lib/pine/library";
import { indKey, useIndicatorLib } from "@/lib/indicators";
import { useAlerts, type Alert } from "./useAlerts";
import { useStrategy, type Sides } from "./useStrategy";
import StrategyForm from "../StrategyForm";
import { cleanSettings, SCRIPT_DEFAULTS, type StratSettings } from "@/lib/stratSettings";
import SidePanel from "./SidePanel";
import SymbolModal from "./SymbolModal";
import AlertModal from "./AlertModal";

const TFS: Tf[] = ["1m", "3m", "5m", "15m", "30m", "1h", "2h", "4h", "6h", "12h", "1d", "1w", "1M"];
const TF_LABEL: Partial<Record<Tf, string>> = { "1d": "1D", "1w": "1W", "1M": "1M" };
const C = { bg: "#07080E", grid: "#11141E", up: "#2ED6A0", dn: "#FF5C72", gold: "#E7C26B" };
interface Ind {
  db: boolean;
  hist: boolean;
  vol: boolean;
}
interface Active {
  uid: string;
  key: string;
  inputs: Record<string, unknown>;
  hidden?: boolean;
}
const DEFAULT_ACTIVE: Active[] = [
  { uid: "e20", key: "builtin:ema", inputs: { Length: 20, Colour: "#F5DA97" } },
  { uid: "e50", key: "builtin:ema", inputs: { Length: 50, Colour: "#7AA7FF" } },
];
const PINE_TF: Record<Tf, string> = { "1m": "1", "3m": "3", "5m": "5", "15m": "15", "30m": "30", "1h": "60", "2h": "120", "4h": "240", "6h": "360", "12h": "720", "1d": "D", "1w": "W", "1M": "M" };
const toHex = (c: unknown) => {
  const m = typeof c === "string" ? /rgba?\((\d+),(\d+),(\d+)/.exec(c) : null;
  return m ? "#" + [m[1], m[2], m[3]].map((x) => (+x).toString(16).padStart(2, "0")).join("") : typeof c === "string" && c.startsWith("#") ? c.slice(0, 7) : "#E7C26B";
};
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
  const { prices, access, session, testMode, toast, isOwner } = useApp();
  const owner = isOwner || testMode;
  const lib = useIndicatorLib(owner);
  const [sym, setSym] = useState(initialSym || "ETHUSDT");
  const [tf, setTf] = useState<Tf>("1h");
  const [ctype, setCtype] = useState<CType>("candles");
  const [ind, setInd] = useState<Ind>({ db: true, hist: false, vol: true });
  const [active, setActive] = useState<Active[]>(DEFAULT_ACTIVE);
  const [dock, setDock] = useState<null | "ind" | "pine">(null);
  const [editOpen, setEditOpen] = useState<string | null>(null);
  const [setInp, setSetInp] = useState<string | null>(null);
  const [barsVer, setBarsVer] = useState(0);
  const [seriesVer, setSeriesVer] = useState(0);
  const [modeId, setModeId] = useState<ModeId>((MODES.find((m) => m.id === initialMode)?.id as ModeId) ?? "D-1h");
  const [modeAuto, setModeAuto] = useState(!initialMode);
  const [symOpen, setSymOpen] = useState<null | "chart" | "wl">(null);
  const [alertOpen, setAlertOpen] = useState(false);
  const [src, setSrc] = useState<Source | null>(null);
  const [msg, setMsg] = useState<string | null>("Loading chart…");
  const [legendBar, setLegendBar] = useState<Candle | null>(null);
  const [tool, setToolS] = useState<ToolId>("cursor");
  const [color, setColor] = useState(COLORS[0]);
  const [magnet, setMagnet] = useState(false);
  const [keep, setKeep] = useState(false);
  const [lockAll, setLockAll] = useState(false);
  const [hideD, setHideD] = useState(false);
  const [sel, setSel] = useState<string | null>(null);
  const [drawings, setDrawings] = useState<Record<string, Drawing[]>>({});
  const [textEd, setTextEd] = useState<{ id: string; x: number; y: number; val: string } | null>(null);
  const [ver, setVer] = useState(0);
  const [plus, setPlus] = useState<{ y: number; p: number; x: number } | null>(null);
  const [menu, setMenu] = useState<{ x: number; y: number; p: number } | null>(null);
  const [swOpen, setSwOpen] = useState(false);
  const [lastPrice, setLastPrice] = useState<number | null>(null);

  const box = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const chart = useRef<IChartApi | null>(null);
  const main = useRef<ISeriesApi<SeriesType> | null>(null);
  const volS = useRef<ISeriesApi<"Histogram"> | null>(null);
  const extra = useRef<ISeriesApi<"Line">[]>([]);
  const bars = useRef<Candle[]>([]);
  const draft = useRef<Drawing | null>(null);
  const lastBump = useRef(0);
  const prefsLoaded = useRef(false);
  const pineDrawn = useRef<Drawn | null>(null);
  const dirty = useRef(true);
  const hist = useRef<{ undo: Drawing[][]; redo: Drawing[][] }>({ undo: [], redo: [] });
  const plusHover = useRef(false);
  const plusTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const alertDrag = useRef<{ id: Alert["id"]; p: number } | null>(null);
  const { alerts, add: addAlert, remove: removeAlert, update: moveAlert } = useAlerts();

  // saved preferences
  useEffect(() => {
    const raw = load<Record<string, unknown>>("db.drawings", {});
    setDrawings(Object.fromEntries(Object.entries(raw).map(([k, v]) => [k, migrate(v)])));
    const p = load<{ tf?: Tf; ctype?: CType; ind?: Ind; sym?: string }>("db.chart", {});
    if (p.tf) setTf(p.tf);
    if (p.ctype) setCtype(p.ctype);
    if (p.ind) setInd((x) => ({ db: p.ind!.db ?? x.db, hist: p.ind!.hist ?? x.hist, vol: p.ind!.vol ?? x.vol }));
    const a = load<Active[] | null>("db.active", null);
    if (Array.isArray(a)) setActive(a);
    const dk = load<null | "ind" | "pine">("db.dock", null);
    if (dk) setDock(dk);
    setTimeout(() => (prefsLoaded.current = true), 0);
    if (p.sym && !initialSym) setSym(p.sym);
  }, [initialSym]);
  useEffect(() => save("db.chart", { tf, ctype, ind, sym }), [tf, ctype, ind, sym]);
  useEffect(() => {
    if (prefsLoaded.current) save("db.active", active);
  }, [active]);
  useEffect(() => {
    if (prefsLoaded.current) save("db.dock", dock);
  }, [dock]);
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
  const strat = useStrategy(sym, access && ind.db && lib.allowed("native:db"), prices[sym] ?? lastPrice, settings, modeId, tf);
  const result = strat.chart ?? strat.results[modeId] ?? null;

  // ---------- indicators (built-ins and the owner's Pine-style scripts) ----------
  const dbOn = ind.db && lib.allowed("native:db");
  const volOn = ind.vol && lib.allowed("native:vol");
  const sourceOf = useCallback((key: string) => (key.startsWith("builtin:") ? builtinByKey(key.slice(8))?.src : lib.scripts.find((x) => indKey.script(x.id) === key)?.source) ?? null, [lib.scripts]);
  const shown = useMemo(() => (lib.ready ? active.filter((a) => lib.allowed(a.key) && sourceOf(a.key)) : []), [active, lib, sourceOf]);
  const outs = useMemo(() => {
    const m: Record<string, { out: RunOut | null; err: PineError | null }> = {};
    const b = bars.current;
    if (!b.length) return m;
    for (const a of shown) {
      try {
        m[a.uid] = { out: runPine(sourceOf(a.key)!, b, a.inputs, PINE_TF[tf], sym), err: null };
      } catch (e) {
        m[a.uid] = { out: null, err: e instanceof PineError ? e : new PineError(String(e), 0) };
      }
    }
    return m;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shown, barsVer, tf, sym, sourceOf]);
  const times = useMemo(() => bars.current.map((b) => (b.t / 1000 + tzShift()) as UTCTimestamp), [barsVer]); // eslint-disable-line react-hooks/exhaustive-deps
  const addInd = (key: string) => {
    if (key === "native:db") return setInd((x) => ({ ...x, db: true }));
    if (key === "native:vol") return setInd((x) => ({ ...x, vol: true }));
    setActive((a) => [...a, { uid: newId(), key, inputs: {} }]);
  };
  const removeInd = (key: string) => {
    if (key === "native:db") return setInd((x) => ({ ...x, db: false }));
    if (key === "native:vol") return setInd((x) => ({ ...x, vol: false }));
    setActive((a) => a.filter((x) => x.key !== key));
  };
  const onChartCount = (key: string) => (key === "native:db" ? (dbOn ? 1 : 0) : key === "native:vol" ? (volOn ? 1 : 0) : shown.filter((a) => a.key === key).length);
  // a Daily Break mode the owner switched off is replaced by the first one still on
  useEffect(() => {
    if (lib.ready && lib.allowedModes.length && !lib.allowedModes.includes(modeId)) setModeId(lib.allowedModes[0]);
  }, [lib.ready, lib.allowedModes, modeId]);


  const dl = useMemo(() => drawings[sym] ?? [], [drawings, sym]);
  const dlRef = useRef(dl);
  dlRef.current = dl;
  /** change this coin's drawings; record = keep an undo step */
  const setDl = useCallback(
    (f: (d: Drawing[]) => Drawing[], record = true) =>
      setDrawings((all) => {
        const cur = all[sym] ?? [];
        const nx = f(cur);
        if (nx === cur) return all;
        if (record) {
          hist.current.undo.push(cur);
          if (hist.current.undo.length > 100) hist.current.undo.shift();
          hist.current.redo = [];
        }
        const next = { ...all, [sym]: nx };
        save("db.drawings", next);
        return next;
      }),
    [sym],
  );
  useEffect(() => {
    hist.current = { undo: [], redo: [] };
    setSel(null);
  }, [sym]);
  const undo = useCallback(() => {
    const prev = hist.current.undo.pop();
    if (!prev) return;
    hist.current.redo.push(dlRef.current);
    setDl(() => prev, false);
    setSel(null);
  }, [setDl]);
  const redo = useCallback(() => {
    const nx = hist.current.redo.pop();
    if (!nx) return;
    hist.current.undo.push(dlRef.current);
    setDl(() => nx, false);
  }, [setDl]);
  const setTool = useCallback((t: ToolId) => {
    setToolS(t);
    draft.current = null;
    dirty.current = true;
  }, []);
  const selD = dl.find((d) => d.id === sel) ?? null;
  const patchSel = (f: Partial<Drawing>) => sel && setDl((d) => d.map((x) => (x.id === sel ? { ...x, ...f } : x)));

  // ---------- chart ----------
  useEffect(() => {
    const el = box.current!;
    const ch = createChart(el, {
      autoSize: true,
      layout: { background: { color: C.bg }, textColor: "#8E95A8", fontFamily: "Inter, sans-serif", fontSize: 12 },
      grid: { vertLines: { color: C.grid }, horzLines: { color: C.grid } },
      crosshair: { mode: CrosshairMode.Normal, vertLine: { color: "#5C4A22", labelBackgroundColor: "#3A3020" }, horzLine: { color: "#5C4A22", labelBackgroundColor: "#3A3020" } },
      rightPriceScale: { borderColor: "#222737", minimumWidth: 78 },
      timeScale: { borderColor: "#222737", timeVisible: true, rightOffset: 8 },
    });
    chart.current = ch;
    ch.timeScale().subscribeVisibleLogicalRangeChange(() => (dirty.current = true));
    ch.subscribeClick(() => {
      setSel(null);
      setMenu(null);
    });
    ch.subscribeCrosshairMove((p) => {
      // the "+" alert button that follows the crosshair on the price scale, like TradingView
      if (p.point && main.current) {
        const pr = main.current.coordinateToPrice(p.point.y);
        if (pr !== null) {
          if (plusTimer.current) clearTimeout(plusTimer.current);
          setPlus({ y: p.point.y, p: pr as number, x: ch.timeScale().width() });
        }
      } else if (!plusHover.current) {
        if (plusTimer.current) clearTimeout(plusTimer.current);
        plusTimer.current = setTimeout(() => !plusHover.current && setPlus(null), 350);
      }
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
    else main.current = ch.addAreaSeries({ lineColor: C.gold, topColor: "rgba(231,194,107,.28)", bottomColor: "rgba(231,194,107,0)", lineWidth: 2, priceFormat: pf });
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    main.current.setData(data.map(shape) as any);
    if (ind.vol) {
      volS.current = ch.addHistogramSeries({ priceFormat: { type: "volume" }, priceScaleId: "", lastValueVisible: false, priceLineVisible: false });
      volS.current.priceScale().applyOptions({ scaleMargins: { top: 0.82, bottom: 0 } });
      volS.current.setData(data.map((b) => ({ time: (b.t / 1000 + tzShift()) as UTCTimestamp, value: b.v, color: b.c >= b.o ? "rgba(46,214,160,.35)" : "rgba(255,92,114,.35)" })));
    }
    dirty.current = true;
    setSeriesVer((v) => v + 1);
  }, [ctype, ind.vol, shape]);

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
        setBarsVer((v) => v + 1);
        setLastPrice(candles[candles.length - 1]?.c ?? null);
        setMsg(null);
        drawSeries();
        resetView();
        stop = streamKline(sym, tf, (c) => {
          const b = bars.current;
          const last = b[b.length - 1];
          if (!last) return;
          if (c.t === last.t) b[b.length - 1] = c;
          else if (c.t > last.t) {
            b.push(c);
            setBarsVer((v) => v + 1);
          } else return;
          if (Date.now() - lastBump.current > 4000) {
            lastBump.current = Date.now();
            setBarsVer((v) => v + 1);
          }
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          main.current?.update(shape(c) as any);
          volS.current?.update({ time: (c.t / 1000 + tzShift()) as UTCTimestamp, value: c.v, color: c.c >= c.o ? "rgba(46,214,160,.35)" : "rgba(255,92,114,.35)" });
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

  // overlay indicators: on the price chart
  useEffect(() => {
    const ch = chart.current;
    const ms = main.current;
    if (!ch || !ms) return;
    clearPine(ch, pineDrawn.current);
    pineDrawn.current = null;
    const markers: { time: UTCTimestamp; position: "aboveBar" | "belowBar" | "inBar"; color: string; shape: "arrowUp" | "arrowDown" | "circle" | "square"; text?: string }[] = [];
    let barCols: (string | null)[] | null = null;
    const all: Drawn = { series: [], lines: [] };
    for (const a of shown) {
      const o = outs[a.uid]?.out;
      if (!o || !o.overlay || a.hidden) continue;
      const d = drawPine(ch, o, times, { overlay: true, hlineHost: ms, precision: prec(bars.current[bars.current.length - 1]?.c ?? 1) });
      all.series.push(...d.series);
      all.lines.push(...d.lines);
      for (const sh of o.shapes) if (times[sh.i] !== undefined) markers.push({ time: times[sh.i], position: sh.pos === "below" ? "belowBar" : sh.pos === "in" ? "inBar" : "aboveBar", color: sh.color, shape: sh.shape, text: sh.text });
      if (o.barColors) barCols = o.barColors;
    }
    pineDrawn.current = all;
    markers.sort((x, y) => x.time - y.time);
    ms.setMarkers(markers);
    if (barCols && (ctype === "candles" || ctype === "hollow" || ctype === "bars")) {
      const bc = barCols;
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      ms.setData(bars.current.map((b, i) => (bc[i] ? { ...(shape(b) as object), color: bc[i]!, wickColor: bc[i]!, borderColor: bc[i]! } : shape(b))) as any);
    }
  }, [outs, shown, times, seriesVer, ctype, shape]);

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
  const symAlerts = useMemo(() => alerts.filter((a) => a.symbol === sym && (a.type === "above" || a.type === "below") && !a.triggered_at && a.value !== null), [alerts, sym]);
  const renderState = useRef({ result, dl, sel, hideD, ind, dbOn, access, price: lastPrice, symAlerts });
  renderState.current = { result, dl, sel, hideD, ind, dbOn, access, price: prices[sym] ?? lastPrice, symAlerts };
  useEffect(() => {
    dirty.current = true;
  }, [result, dl, sel, hideD, ind, dbOn, access, ver, symAlerts]);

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
          const W = ts.width() || svg.clientWidth, H = svg.clientHeight - (ts.height() || 0);
          const view = { X, Y, W, H, tfMs };
          let html = SVG_DEFS;
          if (st.result && st.dbOn && st.access) {
            html += strategySvg({ X, Y, W, lastT: bars.current[bars.current.length - 1].t, tfMs, price: st.price }, st.result, st.ind.hist);
          }
          if (!st.hideD) html += st.dl.map((d) => shapeSvg(d, d.id === st.sel, view)).join("");
          if (draft.current) html += shapeSvg(draft.current, false, view, true);
          // price alerts: dashed gold lines you can drag; × removes
          for (const a of st.symAlerts) {
            const v = alertDrag.current && alertDrag.current.id === a.id ? alertDrag.current.p : (a.value as number);
            const y = Y(v);
            if (y === null) continue;
            const lab = fmt(v);
            const lw = lab.length * 7 + 34;
            const lx = W - lw - 36;
            html += `<g data-alert="${a.id}"><line x1="0" x2="${W}" y1="${y}" y2="${y}" stroke="#E7C26B" stroke-width="1.2" stroke-dasharray="2 4"/><line class="alh" x1="0" x2="${W}" y1="${y}" y2="${y}" stroke="transparent" stroke-width="12"/><g class="alh"><rect x="${lx}" y="${y - 11}" width="${lw}" height="22" rx="5" fill="#E7C26B"/><path transform="translate(${lx + 6} ${y - 7}) scale(.58)" d="M6 16V11a6 6 0 0112 0v5l1.5 2h-15z" fill="#1A1305"/><text x="${lx + 22}" y="${y + 4}" fill="#1A1305" font-size="11.5" font-weight="700" font-family="JetBrains Mono, monospace">${lab}</text></g><g class="alx" data-alertx="${a.id}"><rect x="${lx + lw + 4}" y="${y - 11}" width="22" height="22" rx="5" fill="#11141E" stroke="#E7C26B"/><path d="M${lx + lw + 11} ${y - 4}l8 8M${lx + lw + 19} ${y - 4}l-8 8" stroke="#E7C26B" stroke-width="1.6"/></g></g>`;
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
  const toPt = useCallback(
    (cx: number, cy: number, snap = magnet): Pt | null => {
      const svg = svgRef.current!;
      const r = svg.getBoundingClientRect();
      const x = cx - r.left, y = cy - r.top;
      const l = chart.current?.timeScale().coordinateToLogical(x);
      const p0 = main.current?.coordinateToPrice(y);
      if (l === null || l === undefined || p0 === null || p0 === undefined || !bars.current.length) return null;
      let p = p0 as number;
      let li = l as number;
      if (snap) {
        const i = Math.max(0, Math.min(bars.current.length - 1, Math.round(li)));
        const b = bars.current[i];
        p = [b.o, b.h, b.l, b.c].reduce((a, c) => (Math.abs(c - p) < Math.abs(a - p) ? c : a));
        li = i;
      }
      return { t: logicalToTime(li), p };
    },
    [magnet, logicalToTime],
  );

  const createAlertAt = useCallback(
    async (p: number) => {
      const cur = prices[sym] ?? lastPrice;
      const v = parseFloat(plain(p));
      await addAlert({ symbol: sym, type: cur !== null && v < cur ? "below" : "above", value: v, channels: "In-app, Push", last_price: cur });
      toast("Alert set", `${sym} crossing ${fmt(v)}. Drag the line to move it.`);
      if (typeof Notification !== "undefined" && Notification.permission === "default") Notification.requestPermission();
    },
    [addAlert, prices, sym, lastPrice, toast],
  );

  const openText = (d: Drawing) => {
    const x = X(d.pts[d.t === "callout" ? 1 : 0].t), y = Y(d.pts[d.t === "callout" ? 1 : 0].p);
    const w = svgRef.current?.clientWidth ?? 600;
    setTextEd({ id: d.id, x: Math.max(4, Math.min((x ?? 40) - 10, w - 300)), y: Math.max(4, (y ?? 40) + 12), val: d.txt ?? "" });
  };

  const finish = (d: Drawing, fromTool: ToolId) => {
    draft.current = null;
    dirty.current = true;
    if (d.t === "zoom") {
      const ts = chart.current!.timeScale();
      const a = X(d.pts[0].t), b = X(d.pts[1].t);
      if (a !== null && b !== null && Math.abs(a - b) > 8) {
        const la = ts.coordinateToLogical(Math.min(a, b)), lb = ts.coordinateToLogical(Math.max(a, b));
        if (la !== null && lb !== null) ts.setVisibleLogicalRange({ from: la, to: lb });
      }
      if (!keep) setTool("cursor");
      return;
    }
    const nd = { ...d, pts: finishPts(d.t, d.pts) };
    setDl((x) => [...x, nd]);
    setSel(nd.id);
    if (nd.t === "callout") openText(nd);
    if (!keep || fromTool === "cursor") setTool("cursor");
  };

  /** start or continue drawing with tool t at the pointer */
  const createDown = (t: ToolId, e: React.PointerEvent) => {
    const pt = toPt(e.clientX, e.clientY);
    if (!pt) return;
    const cr = draft.current;
    if (cr) {
      // click-click mode: each click fixes the next point
      const need = POINTS[cr.t] ?? 2;
      if (cr.pts.length >= need) finish(cr, tool);
      else cr.pts.push({ ...pt });
      dirty.current = true;
      return;
    }
    const need = POINTS[t] ?? 2;
    if (need === 1) {
      if (t === "alert") {
        createAlertAt(pt.p);
        if (!keep) setTool("cursor");
        return;
      }
      const d: Drawing = { id: newId(), t, pts: [pt], c: color, w: t === "text" ? 1.5 : 1.5 };
      setDl((x) => [...x, d]);
      setSel(d.id);
      if (t === "text") setTimeout(() => openText(d), 0);
      if (!keep) setTool("cursor");
      return;
    }
    const d: Drawing = { id: newId(), t, pts: need === 0 ? [pt] : [pt, { ...pt }], c: color, w: 1.5 };
    draft.current = d;
    const x0 = e.clientX, y0 = e.clientY;
    let moved = false;
    const mv = (ev: PointerEvent) => {
      const p2 = toPt(ev.clientX, ev.clientY, d.t === "brush" ? false : magnet);
      if (!p2) return;
      if (Math.abs(ev.clientX - x0) + Math.abs(ev.clientY - y0) > 4) moved = true;
      if (d.t === "brush") d.pts.push(p2);
      else d.pts[d.pts.length - 1] = p2;
      dirty.current = true;
    };
    const up = () => {
      window.removeEventListener("pointermove", mv);
      window.removeEventListener("pointerup", up);
      if (draft.current !== d) return;
      if (d.t === "brush") return d.pts.length > 2 ? finish(d, t) : ((draft.current = null), (dirty.current = true));
      if (moved) {
        if (d.pts.length >= need) finish(d, t);
        else d.pts.push({ ...d.pts[d.pts.length - 1] });
      }
      // not moved: stay in click-click mode, the next click places the next point
    };
    window.addEventListener("pointermove", mv);
    window.addEventListener("pointerup", up);
  };

  const onDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (e.button !== 0) return;
    setMenu(null);
    setSwOpen(false);
    const el = e.target as Element;
    if (tool !== "cursor") {
      e.preventDefault();
      createDown(tool, e);
      return;
    }
    const ax = el.closest("[data-alertx]");
    if (ax) {
      const id = ax.getAttribute("data-alertx")!;
      const a = symAlerts.find((x) => String(x.id) === id);
      if (a) removeAlert(a.id);
      return;
    }
    const al = el.closest("[data-alert]");
    if (al) {
      e.preventDefault();
      const id = al.getAttribute("data-alert")!;
      const a = symAlerts.find((x) => String(x.id) === id);
      if (!a) return;
      alertDrag.current = { id: a.id, p: a.value as number };
      const mv = (ev: PointerEvent) => {
        const pt = toPt(ev.clientX, ev.clientY, false);
        if (pt && alertDrag.current) {
          alertDrag.current.p = pt.p;
          dirty.current = true;
        }
      };
      const up = () => {
        window.removeEventListener("pointermove", mv);
        window.removeEventListener("pointerup", up);
        const ad = alertDrag.current;
        alertDrag.current = null;
        if (ad && Math.abs(ad.p - (a.value as number)) > 0) {
          const v = parseFloat(plain(ad.p));
          moveAlert(a.id, v, prices[sym] ?? lastPrice);
          toast("Alert moved", `${sym} crossing ${fmt(v)}`);
        }
        dirty.current = true;
      };
      window.addEventListener("pointermove", mv);
      window.addEventListener("pointerup", up);
      return;
    }
    const g = el.closest("[data-id]");
    if (!g) return;
    e.preventDefault();
    const id = g.getAttribute("data-id")!;
    const orig = dlRef.current.find((d) => d.id === id);
    if (!orig) return;
    setSel(id);
    if (orig.locked || lockAll) return;
    const hEl = el.closest("[data-h]");
    const h = hEl ? +(hEl.getAttribute("data-h") ?? -1) : -1;
    const start = toPt(e.clientX, e.clientY, false);
    if (!start) return;
    const x0 = e.clientX, y0 = e.clientY;
    let moved = false;
    const mv = (ev: PointerEvent) => {
      if (!moved && Math.abs(ev.clientX - x0) + Math.abs(ev.clientY - y0) < 3) return;
      const pt = toPt(ev.clientX, ev.clientY, h >= 0 ? magnet : false);
      if (!pt) return;
      if (!moved) {
        moved = true;
        hist.current.undo.push(dlRef.current);
        hist.current.redo = [];
      }
      const nd = h >= 0 ? applyHandle(orig, h, pt) : { ...orig, pts: orig.pts.map((q) => ({ t: q.t + (pt.t - start.t), p: q.p + (pt.p - start.p) })) };
      setDl((d) => d.map((x) => (x.id === id ? nd : x)), false);
    };
    const up = () => {
      window.removeEventListener("pointermove", mv);
      window.removeEventListener("pointerup", up);
    };
    window.addEventListener("pointermove", mv);
    window.addEventListener("pointerup", up);
  };
  const onMove = (e: React.PointerEvent<SVGSVGElement>) => {
    // click-click mode: the loose point follows the mouse
    const d = draft.current;
    if (!d || e.buttons) return;
    const pt = toPt(e.clientX, e.clientY);
    if (pt) {
      d.pts[d.pts.length - 1] = pt;
      dirty.current = true;
    }
  };
  const onDbl = (e: React.MouseEvent<SVGSVGElement>) => {
    const g = (e.target as Element).closest("[data-id]");
    const d = g && dlRef.current.find((x) => x.id === g.getAttribute("data-id"));
    if (d && (d.t === "text" || d.t === "callout" || d.t === "arrowup" || d.t === "arrowdown")) openText(d);
  };
  // Shift + drag anywhere measures, like TradingView
  const onWrapDownCapture = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.shiftKey && e.button === 0 && tool === "cursor" && !(e.target as Element).closest(".selbar,#txtPop,.plusbtn,.ctxmenu")) {
      e.stopPropagation();
      e.preventDefault();
      createDown("measure", e as unknown as React.PointerEvent);
    }
  };
  const zoomOut = () => {
    const ts = chart.current?.timeScale();
    const r = ts?.getVisibleLogicalRange();
    if (!ts || !r) return;
    const w = r.to - r.from;
    ts.setVisibleLogicalRange({ from: r.from - w * 0.35, to: r.to + w * 0.35 });
  };

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (/INPUT|TEXTAREA|SELECT/.test((document.activeElement as HTMLElement)?.tagName)) return;
      if ((e.key === "Delete" || e.key === "Backspace") && sel) {
        setDl((d) => d.filter((x) => x.id !== sel));
        setSel(null);
      } else if (e.key === "Escape") {
        draft.current = null;
        dirty.current = true;
        setTool("cursor");
        setMenu(null);
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "y") {
        e.preventDefault();
        redo();
      } else if (e.altKey && !e.ctrlKey && !e.metaKey) {
        const map: Record<string, ToolId> = { KeyT: "trend", KeyH: "hline", KeyJ: "hray", KeyV: "vline", KeyC: "cross", KeyF: "fib", KeyR: "rect" };
        if (e.code === "KeyA") {
          e.preventDefault();
          const p = plus?.p ?? prices[sym] ?? lastPrice;
          if (p) createAlertAt(p);
        } else if (map[e.code]) {
          e.preventDefault();
          setTool(map[e.code]);
        }
      }
    };
    document.addEventListener("keydown", k);
    return () => document.removeEventListener("keydown", k);
  }, [sel, setDl, undo, redo, setTool, plus, prices, sym, lastPrice, createAlertAt]);

  const legend = legendBar ?? bars.current[bars.current.length - 1] ?? null;
  const ch = legend ? (legend.c / legend.o - 1) * 100 : 0;
  const coin = coinBySym(sym);
  const ico = (id: string) => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" dangerouslySetInnerHTML={{ __html: ICON[id] }} />;
  const li = legendBar ? bars.current.indexOf(legendBar) : bars.current.length - 1;
  const indRow = (a: Active) => {
    const r = outs[a.uid];
    const o = r?.out;
    const vals = Object.values(a.inputs).filter((v) => typeof v === "number" || (typeof v === "string" && !v.startsWith("#") && !v.startsWith("rgba")));
    const label = `${o?.short ?? lib.catalog.find((c) => c.key === a.key)?.name ?? "Indicator"}${vals.length ? ` ${vals.join(" ")}` : o?.inputs.length ? ` ${o.inputs.filter((x) => x.type === "int" || x.type === "float").map((x) => x.def).join(" ")}` : ""}`;
    return (
      <div className={`irow${a.hidden ? " dim" : ""}`} key={a.uid}>
        <span className="iname">{label}</span>
        {r?.err ? (
          <span className="dn" title={r.err.message}>error{r.err.line ? ` on line ${r.err.line}` : ""}: {r.err.message}</span>
        ) : (
          o?.plots.filter((pl) => pl.width > 0).slice(0, 4).map((pl, k) => (
            <span key={k} className="mono" style={{ color: pl.colors[li] ?? pl.color }}>{pl.values[li] === null || pl.values[li] === undefined ? "—" : fmt(pl.values[li]!)}</span>
          ))
        )}
        <span className="ibtns">
          <button aria-label={a.hidden ? "Show" : "Hide"} title={a.hidden ? "Show" : "Hide"} onClick={() => setActive((x) => x.map((y) => (y.uid === a.uid ? { ...y, hidden: !y.hidden } : y)))}>{ico("eye")}</button>
          {!!o?.inputs.length && (
            <button aria-label="Settings" title="Settings" onClick={() => setSetInp(setInp === a.uid ? null : a.uid)}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><circle cx="12" cy="12" r="3" /><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1" /></svg>
            </button>
          )}
          {owner && (
            <button aria-label="Open in Pine Editor" title="Open in Pine Editor" onClick={() => { setEditOpen(a.key); setDock("pine"); }}>{ico("edit")}</button>
          )}
          <button aria-label="Remove" title="Remove" onClick={() => setActive((x) => x.filter((y) => y.uid !== a.uid))}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
          </button>
        </span>
        {setInp === a.uid && o && (
          <div className="pop inppop" onPointerDown={(e) => e.stopPropagation()}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
              <b>{o.title}</b>
              <button className="btn sm ghost" onClick={() => setSetInp(null)} aria-label="Close settings">✕</button>
            </div>
            {o.inputs.map((inp) => {
              const v = a.inputs[inp.key] ?? inp.def;
              const set = (x: unknown) => setActive((all) => all.map((y) => (y.uid === a.uid ? { ...y, inputs: { ...y.inputs, [inp.key]: x } } : y)));
              return (
                <label className="inprow" key={inp.key}>
                  <span>{inp.title}</span>
                  {inp.type === "bool" ? (
                    <input type="checkbox" checked={v === true} onChange={(e) => set(e.target.checked)} />
                  ) : inp.type === "color" ? (
                    <input type="color" value={toHex(v)} onChange={(e) => set(e.target.value)} />
                  ) : inp.type === "source" ? (
                    <select className="f" value={String(v)} onChange={(e) => set(e.target.value)}>
                      {["close", "open", "high", "low", "hl2", "hlc3", "ohlc4", "hlcc4", "volume"].map((x) => <option key={x}>{x}</option>)}
                    </select>
                  ) : inp.options ? (
                    <select className="f" value={String(v)} onChange={(e) => set(e.target.value)}>
                      {inp.options.map((x) => <option key={String(x)}>{String(x)}</option>)}
                    </select>
                  ) : inp.type === "int" || inp.type === "float" ? (
                    <input className="f mono" type="number" step={inp.step ?? (inp.type === "int" ? 1 : 0.1)} min={inp.min} max={inp.max} value={Number(v)} onChange={(e) => set(Number(e.target.value))} />
                  ) : (
                    <input className="f" value={String(v ?? "")} onChange={(e) => set(e.target.value)} />
                  )}
                </label>
              );
            })}
            <button className="btn sm ghost" style={{ marginTop: 6 }} onClick={() => setActive((all) => all.map((y) => (y.uid === a.uid ? { ...y, inputs: {} } : y)))}>Reset to defaults</button>
          </div>
        )}
      </div>
    );
  };
  const textTool = selD && (selD.t === "text" || selD.t === "callout" || selD.t === "arrowup" || selD.t === "arrowdown");

  return (
    <div className="term">
      <Toolbar
        tool={tool}
        setTool={setTool}
        magnet={magnet}
        setMagnet={setMagnet}
        keep={keep}
        setKeep={setKeep}
        lockAll={lockAll}
        setLockAll={setLockAll}
        hide={hideD}
        setHide={setHideD}
        onZoomOut={zoomOut}
        onUndo={undo}
        onRedo={redo}
        canUndo={hist.current.undo.length > 0}
        canRedo={hist.current.redo.length > 0}
        count={dl.length}
        hasSel={!!sel}
        onDeleteSel={() => {
          setDl((d) => d.filter((x) => x.id !== sel));
          setSel(null);
        }}
        onClear={() => {
          setDl(() => []);
          setSel(null);
        }}
      />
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
          <button className="btn sm" aria-expanded={dock === "ind"} onClick={() => setDock(dock === "ind" ? null : "ind")}>
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M3 17l5-6 4 4 8-9" /><path d="M14 6h6v6" /></svg>Indicators
          </button>
          {owner && (
            <button className="btn sm" aria-expanded={dock === "pine"} onClick={() => setDock(dock === "pine" ? null : "pine")}>
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M8 7l-5 5 5 5M16 7l5 5-5 5" /></svg>Pine Editor
            </button>
          )}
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
                    modes={lib.allowedModes}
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
          {dbOn && access && <span style={{ color: "#E7C26B" }}>Daily Break · {modeById(modeId).name}{strat.loading ? " (loading…)" : ""}</span>}
        </div>
        <div
          className="cwrap"
          onPointerDownCapture={onWrapDownCapture}
          onContextMenu={(e) => {
            const r = e.currentTarget.getBoundingClientRect();
            const p = main.current?.coordinateToPrice(e.clientY - r.top);
            if (p === null || p === undefined) return;
            e.preventDefault();
            setMenu({ x: Math.min(e.clientX - r.left, r.width - 250), y: Math.min(e.clientY - r.top, r.height - 190), p: p as number });
          }}
        >
          <div id="chart" ref={box} />
          {shown.some((a) => outs[a.uid]?.err || outs[a.uid]?.out?.overlay) && (
            <div className="indleg">{shown.filter((a) => outs[a.uid]?.err || outs[a.uid]?.out?.overlay).map(indRow)}</div>
          )}
          {msg && <div className="cmsg">{msg}</div>}
          <svg id="draw" ref={svgRef} className={tool !== "cursor" ? "active" : ""} aria-label="Your drawings" onPointerDown={onDown} onPointerMove={onMove} onDoubleClick={onDbl} />
          {tool !== "cursor" && (
            <div className="toolhint">
              {toolName(tool)}: {tool === "alert" ? "click a price to set an alert" : tool === "brush" ? "hold and draw" : POINTS[tool] === 1 ? "click the chart" : POINTS[tool] === 3 ? "click three points" : "drag, or click two points"} · Esc to cancel
            </div>
          )}
          {plus && tool === "cursor" && !menu && (
            <button
              className="plusbtn"
              style={{ left: plus.x - 26, top: plus.y - 11 }}
              title={`Add alert at ${fmt(plus.p)} (Alt+A)`}
              aria-label={`Add alert at ${fmt(plus.p)}`}
              onMouseEnter={() => (plusHover.current = true)}
              onMouseLeave={() => {
                plusHover.current = false;
                setPlus(null);
              }}
              onClick={() => {
                createAlertAt(plus.p);
                plusHover.current = false;
                setPlus(null);
              }}
            >
              +
            </button>
          )}
          {menu && (
            <div className="pop ctxmenu" role="menu" style={{ left: menu.x, top: menu.y }}>
              <button role="menuitem" onClick={() => { createAlertAt(menu.p); setMenu(null); }}>{ico("alert")}Add alert at {fmt(menu.p)}</button>
              <button role="menuitem" onClick={() => { const d: Drawing = { id: newId(), t: "hline", pts: [{ t: bars.current[bars.current.length - 1]?.t ?? 0, p: menu.p }], c: color, w: 1.5 }; setDl((x) => [...x, d]); setSel(d.id); setMenu(null); }}>{ico("hline")}Horizontal line at {fmt(menu.p)}</button>
              <button role="menuitem" onClick={() => { resetView(); setMenu(null); }}>{ico("zoomout")}Reset chart view</button>
              <button role="menuitem" disabled={!dl.length} onClick={() => { setDl(() => []); setSel(null); setMenu(null); }}>{ico("trash")}Remove {dl.length} drawing{dl.length === 1 ? "" : "s"}</button>
            </div>
          )}
          {selD && tool === "cursor" && !hideD && (
            <div className="selbar" role="toolbar" aria-label={`${toolName(selD.t)} options`}>
              <span className="mut" style={{ fontSize: 12, padding: "0 6px" }}>{toolName(selD.t)}</span>
              <div style={{ position: "relative" }}>
                <button aria-label="Colour" title="Colour" onClick={() => setSwOpen(!swOpen)}>
                  <span className="swatch" style={{ background: selD.c }} />
                </button>
                {swOpen && (
                  <div className="pop swpop">
                    {COLORS.map((c) => (
                      <button key={c} aria-label={`Colour ${c}`} onClick={() => { patchSel({ c }); setColor(c); setSwOpen(false); }}>
                        <span className="swatch" style={{ background: c, outline: c === selD.c ? "2px solid #F4F1EA" : undefined }} />
                      </button>
                    ))}
                  </div>
                )}
              </div>
              <button title="Line thickness" aria-label="Line thickness" onClick={() => patchSel({ w: ((selD.w ?? 1.5) % 3.5) + 1 })}>
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12h16" stroke="currentColor" strokeWidth={Math.min(5, (selD.w ?? 1.5) + 0.5)} strokeLinecap="round" /></svg>
              </button>
              <button title="Line style" aria-label="Line style" onClick={() => { const order: LineStyle[] = ["solid", "dash", "dot"]; patchSel({ s: order[(order.indexOf(selD.s ?? "solid") + 1) % 3] }); }}>
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 12h18" stroke="currentColor" strokeWidth="2" strokeDasharray={selD.s === "dash" ? "5 3" : selD.s === "dot" ? "1 3" : undefined} strokeLinecap="round" /></svg>
              </button>
              {textTool && <button title="Edit text" aria-label="Edit text" onClick={() => openText(selD)}>{ico("edit")}</button>}
              <button title={selD.locked ? "Unlock" : "Lock"} aria-label={selD.locked ? "Unlock" : "Lock"} aria-pressed={!!selD.locked} onClick={() => patchSel({ locked: !selD.locked })}>{ico("lock")}</button>
              <button title="Clone" aria-label="Clone" onClick={() => { const span = (bars.current[1]?.t ?? 0) - (bars.current[0]?.t ?? 0); const d = { ...selD, id: newId(), pts: selD.pts.map((q) => ({ t: q.t + span * 5, p: q.p })) }; setDl((x) => [...x, d]); setSel(d.id); }}>{ico("clone")}</button>
              <button title="Delete (Del)" aria-label="Delete" onClick={() => { setDl((d) => d.filter((x) => x.id !== sel)); setSel(null); }}>{ico("trash")}</button>
            </div>
          )}
          {textEd && (
            <div id="txtPop" style={{ left: textEd.x, top: textEd.y }}>
              <input
                className="f"
                autoFocus
                placeholder="Type your note"
                value={textEd.val}
                onChange={(e) => setTextEd({ ...textEd, val: e.target.value })}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === "Escape") {
                    const v = e.key === "Enter" ? textEd.val.trim() : null;
                    const d = dlRef.current.find((x) => x.id === textEd.id);
                    if (v) setDl((all) => all.map((x) => (x.id === textEd.id ? { ...x, txt: v } : x)));
                    else if (d && !d.txt && d.t === "text") setDl((all) => all.filter((x) => x.id !== textEd.id), false);
                    setTextEd(null);
                  }
                }}
                style={{ width: 220, minHeight: 36 }}
              />
              <button
                className="btn sm gold"
                onClick={() => {
                  const v = textEd.val.trim();
                  const d = dlRef.current.find((x) => x.id === textEd.id);
                  if (v) setDl((all) => all.map((x) => (x.id === textEd.id ? { ...x, txt: v } : x)));
                  else if (d && !d.txt && d.t === "text") setDl((all) => all.filter((x) => x.id !== textEd.id), false);
                  setTextEd(null);
                }}
              >
                Done
              </button>
            </div>
          )}
        </div>
        {shown
          .filter((a) => outs[a.uid]?.out && !outs[a.uid]!.out!.overlay && !a.hidden)
          .map((a) => (
            <IndPane key={a.uid} out={outs[a.uid]!.out!} times={times} main={chart.current}>
              {indRow(a)}
            </IndPane>
          ))}
        {shown.some((a) => a.hidden && outs[a.uid]?.out && !outs[a.uid]!.out!.overlay) && (
          <div className="indleg static">{shown.filter((a) => a.hidden && outs[a.uid]?.out && !outs[a.uid]!.out!.overlay).map(indRow)}</div>
        )}
        <div className="dock">
          <div className="dock-tabs" role="tablist" aria-label="Chart panels">
            <button role="tab" aria-selected={dock === "ind"} onClick={() => setDock(dock === "ind" ? null : "ind")}>Indicators</button>
            {owner && <button role="tab" aria-selected={dock === "pine"} onClick={() => setDock(dock === "pine" ? null : "pine")}>Pine Editor</button>}
            <span style={{ flex: 1 }} />
            {dock && (
              <button aria-label="Close panel" onClick={() => setDock(null)} title="Close panel">
                <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
              </button>
            )}
          </div>
          {dock === "ind" && (
            <IndicatorsTab
              catalog={lib.catalog}
              isOwner={owner}
              canEdit={owner}
              allowed={lib.allowed}
              accessOf={lib.accessOf}
              setAccessFor={async (k, who, on) => {
                const err = await lib.setAccessFor(k, who, on);
                if (err) toast("Could not save the switch", err);
              }}
              onChart={onChartCount}
              onAdd={addInd}
              onRemove={removeInd}
              onEdit={(k) => {
                setEditOpen(k);
                setDock("pine");
              }}
            />
          )}
          {dock === "pine" && owner && (
            <PineEditor scripts={lib.scripts} bars={bars.current} tf={PINE_TF[tf]} sym={sym} canSave={owner} onAdd={(k) => { if (!shown.some((a) => a.key === k)) addInd(k); else setBarsVer((v) => v + 1); }} openId={editOpen} setOpenId={setEditOpen} toast={toast} />
          )}
        </div>
        <div className="cfoot">
          <span className="mock livebadge" style={{ paddingLeft: 0 }}>
            Live prices from {src === "mexc" ? "MEXC futures" : src === "bybit" ? "Bybit" : src === "binance-spot" ? "Binance (spot)" : "Binance futures"}. Times in your time zone.
          </span>
          <span className="mut">Tools on the left · Shift+drag to measure · right-click or the + on the price scale to set an alert</span>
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
        modes={lib.allowedModes}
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
