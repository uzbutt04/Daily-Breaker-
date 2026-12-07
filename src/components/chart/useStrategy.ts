"use client";
// Loads live candles for one coin and runs all five Daily Break modes on them (in the browser).
import { useEffect, useRef, useState } from "react";
import type { Candle, EngineResult, ModeId, Tf } from "@/lib/engine/types";

export type Sides = "short" | "long" | "both";
import { MODES } from "@/lib/engine/modes";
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

export function useStrategy(sym: string, enabled: boolean, livePrice: number | null, sides: Sides = "both") {
  const [results, setResults] = useState<Partial<Record<ModeId, EngineResult>>>({});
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
      for (const m of MODES) {
        const ltf = d.c[m.ltf];
        const htf = d.c[m.htf];
        const daily = d.c["1d"];
        if (!ltf || !htf || !daily) continue;
        out[m.id] = runDailyBreak(m, { ltf: closedOnly(ltf, m.ltf), htf, daily, btcDaily: d.btc, livePrice: priceRef.current ?? undefined, symbol: sym }, { shorts: sides !== "long", longs: sides !== "short" });
      }
      setResults(out);
    };
    const load = async (first: boolean) => {
      if (first) {
        setLoading(true);
        setResults({});
      }
      try {
        const tfs = Object.keys(COUNT) as Tf[];
        const [btc, ...rows] = await Promise.all([btcDaily(), ...tfs.map((tf) => fetchCandles(sym, tf, COUNT[tf]!).then((r) => r.candles))]);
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
  }, [sym, enabled, sides]);

  return { results, loading, error };
}
