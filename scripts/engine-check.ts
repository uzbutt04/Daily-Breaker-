// Quick check of the strategy engine on a saved candle file.
// Usage: npx tsx scripts/engine-check.ts <tradingview-columns.json>
import { readFileSync } from "node:fs";
import { runDailyBreak } from "../src/lib/engine/dailyBreak";
import { MODES } from "../src/lib/engine/modes";
import type { Candle } from "../src/lib/engine/types";

const file = process.argv[2];
const j = JSON.parse(readFileSync(file, "utf8"));
const b = j.bars;
const h1: Candle[] = b.t.map((t: number, i: number) => ({ t: t * 1000, o: b.o[i], h: b.h[i], l: b.l[i], c: b.c[i], v: b.v[i] }));
const agg = (ms: number) => {
  const out: Candle[] = [];
  for (const c of h1) {
    const k = Math.floor(c.t / ms) * ms;
    const last = out[out.length - 1];
    if (last && last.t === k) { last.h = Math.max(last.h, c.h); last.l = Math.min(last.l, c.l); last.c = c.c; last.v += c.v; }
    else out.push({ ...c, t: k });
  }
  return out;
};
const d1 = agg(86_400_000), h4 = agg(14_400_000);
const ltf = h1.slice(0, -1);
for (const id of ["D-1h", "4h-1h"]) {
  const mode = MODES.find((m) => m.id === id)!;
  for (const minScore of [1, 4]) {
    const r = runDailyBreak(mode, { ltf, htf: mode.htf === "1d" ? d1 : h4, daily: d1, btcDaily: d1, symbol: "ETHUSDT" }, { minScore, useDelta: minScore > 1 });
    const ok = r.trades.filter((t) => t.ok);
    const sumR = ok.reduce((a, t) => a + (t.resultR ?? 0), 0);
    console.log(`${id} minScore ${minScore}: breaks ${r.breaks.length}, zones ${r.zones.length}, getReady ${r.getReadys.length}, trades ${r.trades.length}, taken ${ok.length}, total ${sumR.toFixed(2)}R, status: ${r.status.text}`);
    if (minScore === 1) for (const t of r.trades) console.log(`   ${new Date(t.t).toISOString().slice(0, 16)} ${t.kind} e=${t.entry.toFixed(2)} sl=${t.stop.toFixed(2)} tp2=${t.tp2.toFixed(2)} score=${t.score.score} ${t.status} ${t.resultR ?? ""}`);
  }
}
