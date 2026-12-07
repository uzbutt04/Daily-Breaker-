// Live market data from free public exchange APIs (no keys needed).
// Order: Binance USDⓈ-M futures -> Bybit linear perps -> Binance spot market-data mirror.
// Works in the browser and on the server.

import type { Candle, Tf } from "./engine/types";
import { TF_MS } from "./engine/types";
import { coinBySym } from "./coins";

export type Source = "binance" | "bybit" | "binance-spot";

const BYBIT_IV: Record<Tf, string> = {
  "1m": "1", "3m": "3", "5m": "5", "15m": "15", "30m": "30", "1h": "60", "2h": "120", "4h": "240", "6h": "360", "12h": "720", "1d": "D", "1w": "W", "1M": "M",
};

async function getJson(url: string, timeoutMs = 9000): Promise<unknown> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const r = await fetch(url, { signal: ctl.signal, cache: "no-store" });
    if (!r.ok) throw new Error(`${r.status} from ${new URL(url).host}`);
    return await r.json();
  } finally {
    clearTimeout(timer);
  }
}

type BinanceRow = [number, string, string, string, string, string, number, string, number, string, string, string];

const fromBinance = (rows: BinanceRow[]): Candle[] =>
  rows.map((r) => ({ t: r[0], o: +r[1], h: +r[2], l: +r[3], c: +r[4], v: +r[5], tb: +r[9] }));

async function binancePage(base: string, path: string, sym: string, tf: Tf, limit: number, endTime?: number) {
  const q = new URLSearchParams({ symbol: sym, interval: tf, limit: String(limit) });
  if (endTime) q.set("endTime", String(endTime));
  return fromBinance((await getJson(`${base}${path}?${q}`)) as BinanceRow[]);
}

async function bybitPage(sym: string, tf: Tf, limit: number, end?: number): Promise<Candle[]> {
  const q = new URLSearchParams({ category: "linear", symbol: sym, interval: BYBIT_IV[tf], limit: String(limit) });
  if (end) q.set("end", String(end));
  const j = (await getJson(`https://api.bybit.com/v5/market/kline?${q}`)) as { retCode: number; retMsg: string; result: { list: string[][] } };
  if (j.retCode !== 0) throw new Error(`bybit: ${j.retMsg}`);
  return j.result.list
    .map((r) => ({ t: +r[0], o: +r[1], h: +r[2], l: +r[3], c: +r[4], v: +r[5] }))
    .reverse();
}

/** Fetch up to `count` candles (oldest first), paging back when needed. */
async function pageBack(page: (limit: number, endTime?: number) => Promise<Candle[]>, max: number, count: number, tfMs: number): Promise<Candle[]> {
  let out: Candle[] = [];
  let end: number | undefined;
  while (out.length < count) {
    const need = Math.min(max, count - out.length);
    const rows = await page(need, end);
    if (!rows.length) break;
    out = rows.concat(out.filter((x) => x.t > rows[rows.length - 1].t));
    if (rows.length < need) break;
    end = rows[0].t - tfMs;
  }
  return out;
}

let preferred: Source | null = null;

export async function fetchCandles(sym: string, tf: Tf, count = 500): Promise<{ candles: Candle[]; source: Source }> {
  const tfMs = TF_MS[tf];
  const order: Source[] = preferred ? [preferred, ...(["binance", "bybit", "binance-spot"] as Source[]).filter((s) => s !== preferred)] : ["binance", "bybit", "binance-spot"];
  let lastErr: unknown = null;
  for (const src of order) {
    try {
      let candles: Candle[];
      if (src === "binance") {
        candles = await pageBack((lim, end) => binancePage("https://fapi.binance.com", "/fapi/v1/klines", sym, tf, lim, end), 1500, count, tfMs);
      } else if (src === "bybit") {
        const bsym = coinBySym(sym).bybit ?? sym;
        candles = await pageBack((lim, end) => bybitPage(bsym, tf, lim, end), 1000, count, tfMs);
      } else {
        const spot = sym.replace(/^1000/, "");
        candles = await pageBack((lim, end) => binancePage("https://data-api.binance.vision", "/api/v3/klines", spot, tf, lim, end), 1000, count, tfMs);
      }
      if (!candles.length) throw new Error("no candles");
      preferred = src;
      return { candles, source: src };
    } catch (e) {
      lastErr = e;
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error("Could not load prices");
}

/** Drop the candle that is still forming (so the strategy only sees closed candles). */
export function closedOnly(c: Candle[], tf: Tf, now = Date.now()): Candle[] {
  const ms = TF_MS[tf];
  return c.length && c[c.length - 1].t + ms > now ? c.slice(0, -1) : c;
}

export interface Ticker {
  sym: string;
  price: number;
  open24: number;
  pct: number;
}

/** 24h prices for many symbols at once. */
export async function fetchTickers(): Promise<Record<string, Ticker>> {
  const out: Record<string, Ticker> = {};
  try {
    const j = (await getJson("https://fapi.binance.com/fapi/v1/ticker/24hr")) as { symbol: string; lastPrice: string; openPrice: string; priceChangePercent: string }[];
    for (const r of j) out[r.symbol] = { sym: r.symbol, price: +r.lastPrice, open24: +r.openPrice, pct: +r.priceChangePercent };
    preferred ??= "binance";
    return out;
  } catch {
    /* try bybit */
  }
  try {
    const j = (await getJson("https://api.bybit.com/v5/market/tickers?category=linear")) as { result: { list: { symbol: string; lastPrice: string; prevPrice24h: string; price24hPcnt: string }[] } };
    for (const r of j.result.list) {
      const sym = r.symbol === "SHIB1000USDT" ? "1000SHIBUSDT" : r.symbol;
      out[sym] = { sym, price: +r.lastPrice, open24: +r.prevPrice24h, pct: +r.price24hPcnt * 100 };
    }
    return out;
  } catch {
    /* try spot */
  }
  const j = (await getJson("https://data-api.binance.vision/api/v3/ticker/24hr")) as { symbol: string; lastPrice: string; openPrice: string; priceChangePercent: string }[];
  for (const r of j) out[r.symbol] = { sym: r.symbol, price: +r.lastPrice, open24: +r.openPrice, pct: +r.priceChangePercent };
  return out;
}

/** Every USDT perpetual the exchange lists (for the coin search). */
export async function fetchAllSymbols(): Promise<string[]> {
  try {
    const j = (await getJson("https://fapi.binance.com/fapi/v1/exchangeInfo")) as { symbols: { symbol: string; contractType: string; quoteAsset: string; status: string }[] };
    return j.symbols.filter((s) => s.contractType === "PERPETUAL" && s.quoteAsset === "USDT" && s.status === "TRADING").map((s) => s.symbol).sort();
  } catch {
    const j = (await getJson("https://api.bybit.com/v5/market/instruments-info?category=linear&limit=1000")) as { result: { list: { symbol: string; quoteCoin: string; status: string; contractType: string }[] } };
    return j.result.list.filter((s) => s.quoteCoin === "USDT" && s.status === "Trading" && s.contractType === "LinearPerpetual").map((s) => s.symbol).sort();
  }
}

export function currentSource(): Source | null {
  return preferred;
}

/** Live candle stream for the chart. Returns a function that closes it. */
export function streamKline(sym: string, tf: Tf, onCandle: (c: Candle, closed: boolean) => void): () => void {
  let ws: WebSocket | null = null;
  let stopped = false;
  let pollTimer: ReturnType<typeof setInterval> | null = null;
  const src = preferred ?? "binance";

  const poll = () => {
    pollTimer = setInterval(async () => {
      try {
        const { candles } = await fetchCandles(sym, tf, 2);
        const last = candles[candles.length - 1];
        if (last) onCandle(last, false);
      } catch {
        /* keep trying */
      }
    }, 4000);
  };

  try {
    if (src === "binance") {
      ws = new WebSocket(`wss://fstream.binance.com/ws/${sym.toLowerCase()}@kline_${tf}`);
      ws.onmessage = (ev) => {
        const k = JSON.parse(ev.data as string).k;
        if (k) onCandle({ t: k.t, o: +k.o, h: +k.h, l: +k.l, c: +k.c, v: +k.v, tb: +k.V }, !!k.x);
      };
    } else if (src === "bybit") {
      ws = new WebSocket("wss://stream.bybit.com/v5/public/linear");
      const topic = `kline.${BYBIT_IV[tf]}.${coinBySym(sym).bybit ?? sym}`;
      ws.onopen = () => ws?.send(JSON.stringify({ op: "subscribe", args: [topic] }));
      ws.onmessage = (ev) => {
        const j = JSON.parse(ev.data as string);
        if (j.topic === topic && j.data?.[0]) {
          const k = j.data[0];
          onCandle({ t: +k.start, o: +k.open, h: +k.high, l: +k.low, c: +k.close, v: +k.volume }, !!k.confirm);
        }
      };
    } else {
      poll();
    }
    if (ws) {
      ws.onerror = () => {
        if (!stopped && !pollTimer) poll();
      };
      ws.onclose = () => {
        if (!stopped && !pollTimer) poll();
      };
    }
  } catch {
    poll();
  }
  return () => {
    stopped = true;
    ws?.close();
    if (pollTimer) clearInterval(pollTimer);
  };
}

/** Live prices for all symbols (ticker tape, watchlist). */
export function streamTickers(onUpdate: (u: Record<string, number>) => void): () => void {
  let stopped = false;
  let ws: WebSocket | null = null;
  let timer: ReturnType<typeof setInterval> | null = null;
  const poll = () => {
    if (timer) return;
    timer = setInterval(async () => {
      try {
        const t = await fetchTickers();
        const u: Record<string, number> = {};
        for (const k in t) u[k] = t[k].price;
        onUpdate(u);
      } catch {
        /* ignore */
      }
    }, 5000);
  };
  try {
    ws = new WebSocket("wss://fstream.binance.com/ws/!miniTicker@arr");
    ws.onmessage = (ev) => {
      const arr = JSON.parse(ev.data as string) as { s: string; c: string }[];
      const u: Record<string, number> = {};
      for (const r of arr) u[r.s] = +r.c;
      onUpdate(u);
    };
    ws.onerror = () => !stopped && poll();
    ws.onclose = () => !stopped && poll();
  } catch {
    poll();
  }
  return () => {
    stopped = true;
    ws?.close();
    if (timer) clearInterval(timer);
  };
}

/** Everything the engine needs for one coin and one mode. */
export async function loadModeData(sym: string, htf: Tf, ltf: Tf, ltfCount: number) {
  const tasks: Promise<{ candles: Candle[] }>[] = [fetchCandles(sym, ltf, ltfCount), fetchCandles(sym, htf, 220)];
  const needDaily = htf !== "1d";
  if (needDaily) tasks.push(fetchCandles(sym, "1d", 120));
  const res = await Promise.all(tasks);
  return {
    ltf: res[0].candles,
    htf: res[1].candles,
    daily: needDaily ? res[2].candles : res[1].candles,
  };
}
