"use client";
// Loads live candles for one coin and runs all five Daily Break modes on them (in the browser).
import { useEffect, useRef, useState } from "react";
import type { Candle, EngineResult, ModeId, Tf } from "@/lib/engine/types";
import { TF_MS } from "@/lib/engine/types";

export type Sides = "short" | "long" | "both";
import type { StratSettings } from "@/lib/stratSettings";
import { MODES, modeById } from "@/lib/engine/modes";
import { runDailyBreak } from "@/lib/engine/dailyBreak";
import { closedOnly, fetchCandles } from "@/lib/market";

const COUNT: Partial<Record<Tf, number>> = { "1d": 220, "4h": 220, "1h": 1000, "15m": 1500, "5m": 1000 };

let btcCache: { at: number; c: Candle[] } | null = null;
async function btcDaily() {
  if (btcCache && Date.now() - btcCache.at < 10 * 60_000) return btcCache.c;
  const { candles } = await fetchCandles("BTCUSDT", "1d", 220);
  btcCache = { at: Date.now(), c: candles };
  return candles;
}

/**
 * results: every mode on its own entry timeframe (the all-modes list and the signals).
 * chart: the picked mode run on the chart's own candles, which is what the TradingView script draws
 * (on a 4h chart in 4H → 1H mode the script looks for rejections on 4h candles).
 */
export function useStrategy(sym: string, enabled: boolean, livePrice: number | null, settings: StratSettings, modeId: ModeId = "D-1h", chartTf: Tf = "1h") {
  const optsKey = JSON.stringify(settings);
  const [results, setResults] = useState<Partial<Record<ModeId, EngineResult>>>({});
  const [chart, setChart] = useState<EngineResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const data = useRef<{ sym: string; c: Partial<Record<Tf, Candle[]>>; btc: Candle[] } | null>(null);
  const priceRef = useRef(livePrice);
  priceRef.current = livePrice;

  useEffect(() => {
    if (!enabled) return;
    let dead = false;
    const run = () => {
      const d = data.current;
      if (!d || d.sym !== sym) return;
      const out: Partial<Record<ModeId, EngineResult>> = {};
      const sideOpts = JSON.parse(optsKey) as StratSettings;
      for (const m of MODES) {
        const ltf = d.c[m.ltf];
        const htf = d.c[m.htf];
        const daily = d.c["1d"];
        if (!ltf || !htf || !daily) continue;
        out[m.id] = runDailyBreak(m, { ltf: closedOnly(ltf, m.ltf), htf, daily, btcDaily: d.btc, livePrice: priceRef.current ?? undefined, symbol: sym }, sideOpts);
      }
      setResults(out);
      const m = modeById(modeId);
      const own = d.c[chartTf];
      if (chartTf !== m.ltf && own && d.c[m.htf] && d.c["1d"] && TF_MS[chartTf] <= TF_MS[m.htf]) {
        setChart(runDailyBreak(m, { ltf: closedOnly(own, chartTf), ltfTf: chartTf, htf: d.c[m.htf]!, daily: d.c["1d"]!, btcDaily: d.btc, livePrice: priceRef.current ?? undefined, symbol: sym }, sideOpts));
      } else setChart(out[modeId] ?? null);
    };
    const load = async (first: boolean) => {
      if (first) {
        setLoading(true);
        setResults({});
        setChart(null);
      }
      try {
        const tfs = Object.keys(COUNT) as Tf[];
        const cnt = (tf: Tf) => Math.max(COUNT[tf] ?? 0, tf === chartTf ? 1000 : 0);
        if (!tfs.includes(chartTf) && TF_MS[chartTf] <= TF_MS["1d"]) tfs.push(chartTf);
        const [btc, ...rows] = await Promise.all([btcDaily(), ...tfs.map((tf) => fetchCandles(sym, tf, cnt(tf)).then((r) => r.candles))]);
        if (dead) return;
        const c: Partial<Record<Tf, Candle[]>> = {};
        tfs.forEach((tf, i) => (c[tf] = rows[i]));
        data.current = { sym, c, btc };
        setError(null);
        run();
      } catch (e) {
        if (!dead) setError(e instanceof Error ? e.message : String(e));
      } finally {
        if (!dead && first) setLoading(false);
      }
    };
    load(true);
    const t = setInterval(() => load(false), 60_000);
    return () => {
      dead = true;
      clearInterval(t);
    };
  }, [sym, enabled, optsKey, modeId, chartTf]);

  return { results, chart, loading, error };
}
