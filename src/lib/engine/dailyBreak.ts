// Daily Break strategy, ported from the Pine v6 script (daily-break-v2.pine) to TypeScript.
//
// 1) A higher-timeframe (HTF) candle closes below the last HTF swing low = "break" (downtrend).
// 2) The break leaves Entry 1 = HTF fair value gap, Entry 2 = HTF order block.
// 3) Price comes back up into a zone -> wait for a lower-timeframe (LTF) rejection
//    (an LTF candle closes below the last small LTF swing low made around the touch).
// 4) GET READY on that close, then SHORT when price retests the small FVG/OB the rejection left
//    (or enter instantly on the rejection). Stop above the zone and the rejection wick.
//
// Differences from the Pine script, on purpose:
// - The drawing length no longer ends trades. Trades run to stop or target (optional time limit).
// - "Fixed 2R" is called what it is: 50% at 1R + stop to entry + rest at 2R. A true full-2R exit exists too.
// - 24h delta uses Binance taker-buy volume from the same candles, so it has full history
//   (the Pine script estimated it from 1-minute candles, which TradingView keeps only briefly).
// - Every trade is tracked on its own, so the signal log keeps all of them.
// - The BTC trend point is part of every score.
//
// Only closed candles should be passed in `ltf`; pass the live price separately for the LIVE R badge.

import type {
  Tf,
  BreakEvent,
  Candle,
  EngineOpts,
  EngineResult,
  GetReadyEvent,
  ModeCfg,
  ModeStatus,
  ScoreInfo,
  Trade,
  Zone,
  ZoneState,
} from "./types";
import { DEFAULT_OPTS, TF_MS } from "./types";

export interface EngineInput {
  /** closed lower-timeframe candles, oldest first */
  ltf: Candle[];
  /** higher-timeframe candles, oldest first (the forming one may be included; it is ignored until closed) */
  htf: Candle[];
  /** daily candles of the same coin (for the coin trend point). Same as htf when htf is daily. */
  daily: Candle[];
  /** BTC daily candles (for the BTC trend point) */
  btcDaily: Candle[];
  /** latest live price, for the LIVE R badge */
  livePrice?: number;
  symbol?: string;
  /** timeframe of the ltf candles when it is not the mode's own (the chart's timeframe) */
  ltfTf?: Tf;
}

interface ZoneRt extends Zone {
  tb: number; // LTF bar index of the touch
  ext: number; // most extreme price since the touch
  rLvl: number;
  rStop: number;
  rKind: string;
  rk: number; // bar index of GET READY
  grIndex: number;
}

interface TradeRt extends Trade {
  b0: number;
  tpR: number;
}

const DAY = 86_400_000;

function emaSeries(closes: number[], n: number): number[] {
  const out: number[] = [];
  const k = 2 / (n + 1);
  let e = NaN;
  for (let i = 0; i < closes.length; i++) {
    e = i === 0 ? closes[0] : closes[i] * k + e * (1 - k);
    out.push(e);
  }
  return out;
}

/** For each time t, the last daily candle that had closed by t (like close[1] with lookahead in Pine). */
function dailyLookup(daily: Candle[], emaLen: number) {
  const closes = daily.map((d) => d.c);
  const ema = emaSeries(closes, emaLen);
  return (t: number): { close: number; ema: number } | null => {
    // binary search last index with d.t + DAY <= t
    let lo = 0;
    let hi = daily.length - 1;
    let ans = -1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (daily[mid].t + DAY <= t) {
        ans = mid;
        lo = mid + 1;
      } else hi = mid - 1;
    }
    if (ans < emaLen) return null; // not enough history for a fair EMA
    return { close: closes[ans], ema: ema[ans] };
  };
}

export function barDelta(c: Candle): number {
  if (typeof c.tb === "number" && c.v > 0) return 2 * c.tb - c.v; // buy volume - sell volume
  return c.h > c.l ? c.v * ((2 * (c.c - c.l)) / (c.h - c.l) - 1) : 0;
}

export function runDailyBreak(modeIn: ModeCfg, input: EngineInput, optsIn: Partial<EngineOpts> = {}): EngineResult {
  const opts: EngineOpts = { ...DEFAULT_OPTS, ...optsIn };
  // the script's "0 = auto" inputs: a number above 0 replaces the mode's own value
  const mode: ModeCfg = {
    ...modeIn,
    rejW: opts.rejWait > 0 ? opts.rejWait : modeIn.rejW,
    retW: opts.retWait > 0 ? opts.retWait : modeIn.retW,
    wide: opts.wideStop > 0 ? opts.wideStop : modeIn.wide,
  };
  const { ltf, htf } = input;
  const htfMs = TF_MS[mode.htf];
  const ltfMs = TF_MS[input.ltfTf ?? mode.ltf];
  const n = ltf.length;

  const coinDaily = dailyLookup(input.daily, 20);
  const btcDaily = dailyLookup(input.btcDaily, 50);

  // 24h rolling delta on the LTF candles
  const nDay = Math.max(1, Math.round(DAY / ltfMs));
  const cvd: number[] = new Array(n);
  {
    let run = 0;
    for (let i = 0; i < n; i++) {
      run += barDelta(ltf[i]);
      if (i >= nDay) run -= barDelta(ltf[i - nDay]);
      cvd[i] = run;
    }
  }

  // HTF state
  const hO: number[] = [];
  const hH: number[] = [];
  const hL: number[] = [];
  const hC: number[] = [];
  const hT: number[] = [];
  let plV: number | null = null;
  let plI = -1;
  let plU = true;
  let phV: number | null = null;
  let phI = -1;
  let phU = true;
  let hNext = 0;

  // LTF swing points
  let lPLv: number | null = null;
  let lPLb = -1;
  let lPHv: number | null = null;
  let lPHb = -1;

  const active: ZoneRt[] = [];
  const allZones: ZoneRt[] = [];
  const breaks: BreakEvent[] = [];
  const getReadys: GetReadyEvent[] = [];
  const trades: TradeRt[] = [];
  let zoneSeq = 0;
  let breakSeq = 0;
  let lastF = null as ZoneRt | null;
  let lastO = null as ZoneRt | null;

  const score = (side: 1 | -1, ent: number, stop: number, t: number, i: number): ScoreInfo => {
    const cd = coinDaily(t);
    const bd = btcDaily(t);
    const coinTrend = cd ? (side === -1 ? cd.close < cd.ema : cd.close > cd.ema) : false;
    const btcTrend = bd ? (side === -1 ? bd.close < bd.ema : bd.close > bd.ema) : false;
    const hr = new Date(t).getUTCHours();
    const session = hr >= 7 && hr < 17;
    const wideStop = (Math.abs(stop - ent) / ent) * 100 > mode.wide;
    const s = 1 + (coinTrend ? 1 : 0) + (btcTrend ? 1 : 0) + (session ? 1 : 0) + (wideStop ? 1 : 0);
    const known = i - 1 >= nDay;
    const delta = known ? (side === -1 ? cvd[i - 1] < 0 : cvd[i - 1] > 0) : null;
    const ok = s >= opts.minScore && (!opts.useDelta || delta !== false);
    return { score: s, coinTrend, btcTrend, session, wideStop, delta, ok };
  };

  const targetR = (side: 1 | -1, ent: number, risk: number, tg: number) => {
    const tgR = side === -1 ? (ent - tg) / risk : (tg - ent) / risk;
    if (opts.exit === "full1R") return 1;
    if (opts.exit === "swing") return Math.max(tgR, 1.5);
    return 2;
  };

  const openTrade = (z: ZoneRt, i: number, ent: number, stop: number, onRetest: boolean) => {
    const c = ltf[i];
    const side = z.side;
    const risk = Math.abs(ent - stop);
    const tpR = targetR(side, ent, risk, z.tg);
    const sc = score(side, ent, stop, c.t, i);
    const split = opts.exit === "split2R" || opts.exit === "swing";
    const tp2 = ent + side * tpR * risk;
    const tp1 = split ? ent + side * risk : tp2;
    const tr: TradeRt = {
      id: `${mode.id}:${input.symbol ?? ""}:${c.t}:${z.kind}`,
      zoneId: z.id,
      side,
      kind: z.kind,
      t: c.t,
      at: side === -1 ? c.h : c.l,
      entry: ent,
      stop,
      tp1,
      tp2,
      split: split && Math.abs(tp2 - tp1) > risk * 0.01,
      onRetest,
      score: sc,
      ok: sc.ok,
      status: "open",
      hit1T: null,
      closeT: null,
      resultR: null,
      b0: i,
      tpR,
    };
    trades.push(tr);
  };

  const finishZone = (z: ZoneRt, st: ZoneState, t: number) => {
    z.state = st;
    z.tOut = t;
  };

  const pushHtf = (k: number, nowT: number) => {
    const c = htf[k];
    hO.push(c.o);
    hH.push(c.h);
    hL.push(c.l);
    hC.push(c.c);
    hT.push(c.t);
    const m = hH.length;
    if (m < 5) return;
    const p = m - 3;
    let isH = true;
    let isL = true;
    for (let q = p - 2; q <= p + 2; q++) {
      if (q === p) continue;
      if (hH[q] >= hH[p]) isH = false;
      if (hL[q] <= hL[p]) isL = false;
    }
    if (isH) {
      phV = hH[p];
      phI = p;
      phU = false;
    }
    if (isL) {
      plV = hL[p];
      plI = p;
      plU = false;
    }
    const lc = hC[m - 1];
    const tE = nowT + opts.zoneLife * htfMs;

    // break DOWN -> short zones
    if (!plU && plV !== null && lc < plV) {
      plU = true;
      const br: BreakEvent = { id: ++breakSeq, side: -1, level: plV, fromT: hT[plI], t: hT[m - 1] };
      breaks.push(br);
      if (opts.shorts) {
        let ei = plI;
        for (let q = plI; q <= m - 1; q++) if (hH[q] > hH[ei]) ei = q;
        let fLo: number | null = null;
        let fHi: number | null = null;
        const lowQ = Math.max(ei + 2, 2);
        for (let q = m - 1; q >= lowQ; q--) {
          if (hH[q] < hL[q - 2]) {
            fLo = hH[q];
            fHi = hL[q - 2];
            break;
          }
        }
        let oLo = hL[ei];
        let oHi = hH[ei];
        for (let q = ei; q >= Math.max(0, ei - 5); q--) {
          if (hC[q] > hO[q]) {
            oLo = hL[q];
            oHi = hH[q];
            break;
          }
        }
        let tg = hL[ei];
        for (let q = ei; q <= m - 1; q++) tg = Math.min(tg, hL[q]);
        lastF = null;
        lastO = null;
        if (opts.useFvg && fLo !== null && fHi !== null) lastF = addZone(-1, "FVG", fLo, fHi, tg, nowT, tE, br.id);
        if (opts.useOb) lastO = addZone(-1, "OB", oLo, oHi, tg, nowT, tE, br.id);
      }
    }
    // break UP -> long zones
    if (!phU && phV !== null && lc > phV) {
      phU = true;
      const br: BreakEvent = { id: ++breakSeq, side: 1, level: phV, fromT: hT[phI], t: hT[m - 1] };
      breaks.push(br);
      if (opts.longs) {
        let ei = phI;
        for (let q = phI; q <= m - 1; q++) if (hL[q] < hL[ei]) ei = q;
        let fLo: number | null = null;
        let fHi: number | null = null;
        const lowQ = Math.max(ei + 2, 2);
        for (let q = m - 1; q >= lowQ; q--) {
          if (hL[q] > hH[q - 2]) {
            fLo = hH[q - 2];
            fHi = hL[q];
            break;
          }
        }
        let oLo = hL[ei];
        let oHi = hH[ei];
        for (let q = ei; q >= Math.max(0, ei - 5); q--) {
          if (hC[q] < hO[q]) {
            oLo = hL[q];
            oHi = hH[q];
            break;
          }
        }
        let tg = hH[ei];
        for (let q = ei; q <= m - 1; q++) tg = Math.max(tg, hH[q]);
        lastF = null;
        lastO = null;
        if (opts.useFvg && fLo !== null && fHi !== null) lastF = addZone(1, "FVG", fLo, fHi, tg, nowT, tE, br.id);
        if (opts.useOb) lastO = addZone(1, "OB", oLo, oHi, tg, nowT, tE, br.id);
      }
    }
  };

  function addZone(side: 1 | -1, kind: "FVG" | "OB", lo: number, hi: number, tg: number, t0: number, tEnd: number, breakId: number): ZoneRt {
    const z: ZoneRt = {
      id: ++zoneSeq,
      side,
      kind,
      lo,
      hi,
      tg,
      t0,
      tEnd,
      state: "waiting",
      tOut: null,
      touchT: null,
      breakId,
      tb: -1,
      ext: NaN,
      rLvl: NaN,
      rStop: NaN,
      rKind: "",
      rk: -1,
      grIndex: -1,
    };
    active.push(z);
    allZones.push(z);
    return z;
  }

  // HTF candles that closed before the LTF history starts
  const firstT = n > 0 ? ltf[0].t : Infinity;
  while (hNext < htf.length && htf[hNext].t + htfMs <= firstT) {
    pushHtf(hNext, htf[hNext].t + htfMs);
    hNext++;
  }
  // zones created before our LTF history: we cannot know if they were already used, so drop the old ones
  for (let k = active.length - 1; k >= 0; k--) {
    const z = active[k];
    if (z.tEnd <= firstT) {
      finishZone(z, "expired", z.tEnd);
      active.splice(k, 1);
    }
  }

  for (let i = 0; i < n; i++) {
    const c = ltf[i];
    const t = c.t;

    // 1) HTF candles that have closed by the start of this LTF candle
    while (hNext < htf.length && htf[hNext].t + htfMs <= t) {
      pushHtf(hNext, t);
      hNext++;
    }

    // 2) zones: touch -> rejection -> get ready -> retest -> filled
    for (let k = 0; k < active.length; k++) {
      const z = active[k];
      const s = z.side;
      if (z.state === "getReady") {
        const gr = getReadys[z.grIndex];
        if (i - z.rk > mode.retW) {
          finishZone(z, "noRetest", t);
          gr.outcome = "noRetest";
        } else if (s === -1 ? c.h >= z.rStop : c.l <= z.rStop) {
          finishZone(z, "noRetest", t);
          gr.outcome = "noRetest";
        } else if (s === -1 ? c.h >= z.rLvl : c.l <= z.rLvl) {
          finishZone(z, "filled", t);
          gr.outcome = "filled";
          const ent = s === -1 ? Math.max(z.rLvl, c.o) : Math.min(z.rLvl, c.o);
          openTrade(z, i, ent, z.rStop, true);
        }
      }
      if (z.state === "waiting" || z.state === "inZone") {
        if (t >= z.tEnd) {
          finishZone(z, "expired", t);
        } else if (s === -1 ? c.c > z.hi : c.c < z.lo) {
          finishZone(z, "closedThrough", t);
        } else {
          if (z.state === "waiting" && (s === -1 ? c.h >= z.lo : c.l <= z.hi)) {
            z.state = "inZone";
            z.tb = i;
            z.touchT = t;
            z.ext = s === -1 ? c.h : c.l;
          }
          if (z.state === "inZone") {
            z.ext = s === -1 ? Math.max(z.ext, c.h) : Math.min(z.ext, c.l);
            const rej =
              s === -1
                ? lPLv !== null && lPLb >= z.tb - mode.inner && c.c < lPLv
                : lPHv !== null && lPHb >= z.tb - mode.inner && c.c > lPHv;
            if (i - z.tb > mode.rejW) {
              finishZone(z, "expired", t);
            } else if (rej) {
              const stop = s === -1 ? Math.max(z.ext, z.hi) * 1.0005 : Math.min(z.ext, z.lo) * 0.9995;
              if (opts.entryStyle === "instant") {
                const risk = Math.abs(c.c - stop);
                if (risk < c.c * 0.001) finishZone(z, "expired", t);
                else {
                  finishZone(z, "filled", t);
                  openTrade(z, i, c.c, stop, false);
                }
              } else {
                // retest level: the small FVG the rejection move left, otherwise its order block
                const nb = Math.min(i - z.tb, 150);
                let lvl: number | null = null;
                let lk = "";
                for (let q = 0; q <= nb; q++) {
                  const a = i - q;
                  const b = i - q - 2;
                  if (b < 0) break;
                  if (s === -1 ? ltf[a].h < ltf[b].l : ltf[a].l > ltf[b].h) {
                    lvl = s === -1 ? ltf[a].h : ltf[a].l;
                    lk = `${mode.ltfName} FVG`;
                    break;
                  }
                }
                if (lvl === null) {
                  let ei = 0;
                  for (let q = 0; q <= nb; q++) {
                    if (i - q < 0) break;
                    if (s === -1 ? ltf[i - q].h > ltf[i - ei].h : ltf[i - q].l < ltf[i - ei].l) ei = q;
                  }
                  for (let q = ei; q <= ei + 5; q++) {
                    const a = i - q;
                    if (a < 0) break;
                    if (s === -1 ? ltf[a].c > ltf[a].o : ltf[a].c < ltf[a].o) {
                      lvl = s === -1 ? ltf[a].l : ltf[a].h;
                      lk = `${mode.ltfName} OB`;
                      break;
                    }
                  }
                }
                const riskR = lvl === null ? 0 : Math.abs(stop - lvl);
                if (lvl === null || (s === -1 ? lvl >= stop : lvl <= stop) || riskR < lvl * 0.0008) {
                  finishZone(z, "expired", t);
                } else {
                  z.state = "getReady";
                  z.rLvl = lvl;
                  z.rStop = stop;
                  z.rKind = lk;
                  z.rk = i;
                  const tpR = targetR(s, lvl, riskR, z.tg);
                  const split = opts.exit === "split2R" || opts.exit === "swing";
                  const tp2 = lvl + s * tpR * riskR;
                  z.grIndex = getReadys.length;
                  getReadys.push({
                    zoneId: z.id,
                    side: s,
                    t,
                    at: s === -1 ? c.h : c.l,
                    level: lvl,
                    levelKind: lk,
                    stop,
                    tp1: split ? lvl + s * riskR : tp2,
                    tp2,
                    until: t + mode.retW * ltfMs,
                    score: score(s, lvl, stop, t, i),
                    outcome: "waiting",
                  });
                }
              }
            }
          }
        }
      }
    }
    for (let k = active.length - 1; k >= 0; k--) {
      const st = active[k].state;
      if (st !== "waiting" && st !== "inZone" && st !== "getReady") active.splice(k, 1);
    }

    // 3) open trades: stop / TP1 / TP2 (the entry candle itself is skipped, like the script)
    for (const tr of trades) {
      if (tr.closeT !== null || i <= tr.b0) continue;
      const s = tr.side;
      const hit1Before = tr.hit1T !== null;
      const stopNow = hit1Before && tr.split ? tr.entry : tr.stop;
      const hitS = s === -1 ? c.h >= stopNow : c.l <= stopNow;
      const hit1 = s === -1 ? c.l <= tr.tp1 : c.h >= tr.tp1;
      const hit2 = s === -1 ? c.l <= tr.tp2 : c.h >= tr.tp2;
      if (hitS) {
        tr.closeT = t;
        if (hit1Before && tr.split) {
          tr.status = "breakeven";
          tr.resultR = 0.5;
        } else {
          tr.status = "stop";
          tr.resultR = -1;
        }
        continue;
      }
      if (!hit1Before && hit1) {
        tr.hit1T = t;
        tr.status = "tp1";
        if (!tr.split) {
          tr.closeT = t;
          tr.status = "tp2";
          tr.resultR = tr.tpR;
          continue;
        }
      }
      if (tr.hit1T !== null && hit2) {
        tr.closeT = t;
        tr.status = "tp2";
        tr.resultR = 0.5 + 0.5 * tr.tpR;
        continue;
      }
      if (opts.maxHoldBars > 0 && i - tr.b0 >= opts.maxHoldBars) {
        tr.closeT = t;
        tr.status = "timeout";
        const risk = Math.abs(tr.entry - tr.stop);
        const r = (s * (c.c - tr.entry)) / risk;
        tr.resultR = tr.hit1T !== null && tr.split ? 0.5 + 0.5 * r : r;
      }
    }

    // 4) LTF swing points (after the checks, so only finished swings count): pivot 2 left / 2 right
    if (i >= 4) {
      const p = i - 2;
      let isL = true;
      let isH = true;
      for (let q = p - 2; q <= p + 2; q++) {
        if (q === p) continue;
        if (ltf[q].l <= ltf[p].l) isL = false;
        if (ltf[q].h >= ltf[p].h) isH = false;
      }
      if (isL) {
        lPLv = ltf[p].l;
        lPLb = p;
      }
      if (isH) {
        lPHv = ltf[p].h;
        lPHb = p;
      }
    }
  }

  const lastC = n > 0 ? ltf[n - 1] : null;
  const price = input.livePrice ?? lastC?.c ?? null;
  const status = pickStatus(mode, active, trades, getReadys, price);

  return {
    mode,
    zones: allZones.map(stripZone),
    breaks,
    getReadys,
    trades: trades.map(stripTrade),
    lastBreak: breaks.length ? breaks[breaks.length - 1] : null,
    lastFvg: lastF ? stripZone(lastF) : null,
    lastOb: lastO ? stripZone(lastO) : null,
    status,
    lastPrice: price,
    lastT: lastC ? lastC.t : null,
  };
}

function stripZone(z: ZoneRt): Zone {
  const { id, side, kind, lo, hi, tg, t0, tEnd, state, tOut, touchT, breakId } = z;
  return { id, side, kind, lo, hi, tg, t0, tEnd, state, tOut, touchT, breakId };
}

function stripTrade(t: TradeRt): Trade {
  const { b0: _b0, tpR: _tpR, ...rest } = t;
  return rest;
}

export function liveR(tr: Trade, price: number) {
  const risk = Math.abs(tr.entry - tr.stop);
  return risk > 0 ? (tr.side * (price - tr.entry)) / risk : 0;
}

function pickStatus(mode: ModeCfg, active: ZoneRt[], trades: TradeRt[], grs: GetReadyEvent[], price: number | null): ModeStatus {
  // like the script's dashboard: an open trade (even one the filters skipped) comes first,
  // then get ready, then in zone, then the nearest waiting zone
  const SIDE = (s: number) => (s === -1 ? "SHORT" : "LONG");
  const closed = trades.filter((t) => t.closeT !== null && t.resultR !== null);
  const lc = closed.length ? closed.reduce((a, b) => (b.closeT! > a.closeT! ? b : a)) : null;
  const last = lc ? { r: lc.resultR!, t: lc.closeT! } : undefined;
  const openT = [...trades].reverse().find((t) => t.closeT === null);
  if (openT) {
    const r = price !== null ? liveR(openT, price) : 0;
    return {
      kind: "trade",
      side: openT.side,
      text: `${SIDE(openT.side)} ${openT.ok ? "ACTIVE" : "(filtered)"}${openT.hit1T !== null ? " · TP1 ✓, stop at entry" : ""}`,
      trade: stripTrade(openT),
      liveR: r,
      filtered: !openT.ok,
    };
  }
  const gr = active.filter((z) => z.state === "getReady");
  if (gr.length) {
    const z = gr[gr.length - 1];
    const g = grs[z.grIndex];
    return { kind: "getReady", side: z.side, text: g && !g.score.ok ? "get ready (filtered)" : `GET READY ${SIDE(z.side)}`, getReady: g, zone: stripZone(z), filtered: g ? !g.score.ok : false };
  }
  const inz = active.filter((z) => z.state === "inZone");
  if (inz.length) {
    const z = inz[inz.length - 1];
    return { kind: "inZone", side: z.side, text: `in zone · ${SIDE(z.side)}`, zone: stripZone(z), last };
  }
  const w = active.filter((z) => z.state === "waiting");
  if (w.length) {
    let best = w[0];
    if (price !== null) {
      for (const z of w) if (Math.abs(price - (z.lo + z.hi) / 2) < Math.abs(price - (best.lo + best.hi) / 2)) best = z;
    }
    return { kind: "waiting", side: best.side, text: `waiting · ${SIDE(best.side)}`, zone: stripZone(best), last };
  }
  return { kind: "none", side: 0, text: "no setup", last };
}

export function zoneStatusText(z: Zone | null, ltfName: string): string {
  if (!z) return "—";
  switch (z.state) {
    case "waiting":
      return "waiting for price";
    case "inZone":
      return `in zone · watch ${ltfName} rejection`;
    case "getReady":
      return "GET READY · waiting for retest";
    case "filled":
      return "✓ triggered";
    case "closedThrough":
      return "closed through · cancelled";
    case "noRetest":
      return "no retest · skipped";
    default:
      return "expired";
  }
}

export function tradeStatusText(t: Trade): string {
  switch (t.status) {
    case "open":
      return "Live";
    case "tp1":
      return "✓ TP1 hit · stop at entry";
    case "stop":
      return "✕ Stopped out";
    case "breakeven":
      return "✓ TP1 hit, rest closed at entry";
    case "tp2":
      return t.split ? "✓ TP2 hit · trade done" : "✓ Target hit · trade done";
    case "timeout":
      return "Time limit reached";
  }
}

export function scoreLabel(s: ScoreInfo, useDelta = true) {
  return `${s.score}/5${useDelta ? (s.delta === null ? " Δ?" : s.delta ? " Δ✓" : " Δ✗") : ""}`;
}

export function scoreLines(s: ScoreInfo, side: 1 | -1): string[] {
  const y = (b: boolean) => (b ? "✓" : "✗");
  return [
    `${y(s.coinTrend)} coin daily trend`,
    `${y(s.btcTrend)} BTC daily trend`,
    `${y(s.session)} London/NY hours`,
    `${y(s.wideStop)} wide zone stop`,
    s.delta === null ? "– 24h delta (no data)" : `${y(s.delta)} 24h delta ${side === -1 ? "net selling" : "net buying"}`,
  ];
}
