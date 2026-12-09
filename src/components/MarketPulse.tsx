"use client";
// "Market pulse": live sparkline cards for the main coins (last 48 hours, 1H candles), linked to the chart.
import Link from "next/link";
import { useEffect, useState } from "react";
import { fetchCandles } from "@/lib/market";
import { useApp } from "./AppProvider";
import { fmt, signedPct } from "@/lib/format";

const SYMS = ["BTCUSDT", "ETHUSDT", "SOLUSDT", "BNBUSDT", "XRPUSDT", "DOGEUSDT", "ADAUSDT", "LINKUSDT"];

function spark(v: number[], up: boolean, id: string) {
  if (v.length < 2) return null;
  const lo = Math.min(...v), hi = Math.max(...v);
  const W = 200, H = 54;
  const pts = v.map((x, i) => [(i / (v.length - 1)) * W, H - 4 - ((x - lo) / (hi - lo || 1)) * (H - 8)]);
  const d = pts.map((p, i) => `${i ? "L" : "M"}${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join("");
  const col = up ? "#2ED6A0" : "#FF5C72";
  return (
    <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true">
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={col} stopOpacity=".32" />
          <stop offset="1" stopColor={col} stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={`${d}L${W} ${H}L0 ${H}Z`} fill={`url(#${id})`} />
      <path d={d} fill="none" stroke={col} strokeWidth="1.8" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

export default function MarketPulse() {
  const { prices } = useApp();
  const [data, setData] = useState<Record<string, number[]>>({});

  useEffect(() => {
    let dead = false;
    SYMS.forEach((s) =>
      fetchCandles(s, "1h", 48)
        .then(({ candles }) => !dead && setData((d) => ({ ...d, [s]: candles.map((c) => c.c) })))
        .catch(() => {}),
    );
    return () => {
      dead = true;
    };
  }, []);

  return (
    <section style={{ marginBottom: 34 }} aria-labelledby="pulseH">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", gap: 12, flexWrap: "wrap", marginBottom: 14 }}>
        <div>
          <h2 id="pulseH" style={{ fontSize: "clamp(26px,2.6vw,34px)" }}>Market pulse</h2>
          <p className="mut" style={{ margin: "6px 0 0" }}>The last 48 hours, live. Tap a coin to open its chart.</p>
        </div>
        <span className="mock livebadge">Live</span>
      </div>
      <div className="pulse">
        {SYMS.map((s) => {
          const v = data[s] ?? [];
          const last = prices[s] ?? v[v.length - 1];
          const ch = v.length && last ? (last / v[0] - 1) * 100 : 0;
          return (
            <Link key={s} className="pcard" href={`/chart?sym=${s}`}>
              <div className="h">
                <b>{s.replace("USDT", "")}</b>
                <span className={`mono ${ch >= 0 ? "up" : "dn"}`} style={{ fontSize: 13 }}>{v.length ? signedPct(ch) : ""}</span>
              </div>
              <div className="px">{last ? fmt(last) : "…"}</div>
              {spark(last && v.length ? [...v.slice(0, -1), last] : v, ch >= 0, `sp${s}`) ?? <div style={{ height: 60 }} />}
            </Link>
          );
        })}
      </div>
    </section>
  );
}
