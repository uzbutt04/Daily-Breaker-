// Runs the Daily Break strategy over many coins on live exchange candles (server side).
import type { Candle, ModeId } from "./engine/types";
import { runDailyBreak } from "./engine/dailyBreak";
import { modeById, SIGNAL_MODES } from "./engine/modes";
import { closedOnly, fetchCandles, type Source } from "./market";
import { DEFAULT_SCAN } from "./coins";
import { getReadyToSetup, tradeToSignal, type Setup, type Signal } from "./signal";

export interface ScanResult {
  signals: Signal[];
  setups: Setup[];
  prices: Record<string, number>;
  errors: string[];
  source: Source | null;
  at: number;
}

export function scanCoins(): string[] {
  const env = process.env.SCAN_COINS;
  if (!env) return DEFAULT_SCAN;
  return env
    .split(",")
    .map((s) => s.trim().toUpperCase())
    .filter(Boolean)
    .map((s) => (s.endsWith("USDT") ? s : `${s}USDT`));
}

async function pool<T>(items: T[], n: number, fn: (x: T) => Promise<void>) {
  let i = 0;
  await Promise.all(
    Array.from({ length: Math.min(n, items.length) }, async () => {
      while (i < items.length) await fn(items[i++]);
    }),
  );
}

export async function runScan(modes: ModeId[] = SIGNAL_MODES, coins = scanCoins(), sides: "short" | "long" | "both" = "short"): Promise<ScanResult> {
  const errors: string[] = [];
  const signals: Signal[] = [];
  const setups: Setup[] = [];
  const prices: Record<string, number> = {};
  let source: Source | null = null;

  const btc = await fetchCandles("BTCUSDT", "1d", 220);
  source = btc.source;
  const btcDaily = btc.candles;

  // which timeframes each coin needs
  const tfs = new Set<string>();
  for (const id of modes) {
    const m = modeById(id);
    tfs.add(m.htf);
    tfs.add(m.ltf);
  }
  tfs.add("1d");
  const count = (tf: string) => (tf === "1h" ? 1000 : tf === "15m" ? 1500 : tf === "5m" ? 1000 : 220);

  await pool(coins, 4, async (sym) => {
    try {
      const data: Record<string, Candle[]> = {};
      for (const tf of tfs) {
        data[tf] = sym === "BTCUSDT" && tf === "1d" ? btcDaily : (await fetchCandles(sym, tf as never, count(tf))).candles;
      }
      const daily = data["1d"];
      prices[sym] = daily[daily.length - 1]?.c;
      for (const id of modes) {
        const mode = modeById(id);
        const ltf = closedOnly(data[mode.ltf], mode.ltf);
        const res = runDailyBreak(mode, { ltf, htf: data[mode.htf], daily, btcDaily, symbol: sym }, { shorts: sides !== "long", longs: sides !== "short" });
        for (const t of res.trades) if (t.ok) signals.push(tradeToSignal(sym, id, t));
        for (const g of res.getReadys) if (g.outcome === "waiting" && g.score.ok) setups.push(getReadyToSetup(sym, id, g));
      }
    } catch (e) {
      errors.push(`${sym}: ${e instanceof Error ? e.message : String(e)}`);
    }
  });

  signals.sort((a, b) => b.openedAt - a.openedAt);
  setups.sort((a, b) => b.seenAt - a.seenAt);
  return { signals, setups, prices, errors, source, at: Date.now() };
}

// small in-memory cache so many visitors do not hit the exchange at once
let cache: { at: number; res: ScanResult } | null = null;
let inflight: Promise<ScanResult> | null = null;

export async function cachedScan(maxAgeMs = 5 * 60_000): Promise<ScanResult> {
  if (cache && Date.now() - cache.at < maxAgeMs) return cache.res;
  inflight ??= runScan()
    .then((res) => {
      cache = { at: Date.now(), res };
      return res;
    })
    .finally(() => {
      inflight = null;
    });
  return inflight;
}
