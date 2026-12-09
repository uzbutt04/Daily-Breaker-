"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import type { EngineResult, ModeId, Tf } from "@/lib/engine/types";
import { MODES } from "@/lib/engine/modes";
import { liveR, scoreLabel, scoreLines, tradeStatusText, zoneStatusText } from "@/lib/engine/dailyBreak";
import { COINS, coinBySym } from "@/lib/coins";
import { ago, fmt, plain, signedPct, tStr, usd } from "@/lib/format";
import { useApp } from "../AppProvider";
import { Lv4, copy } from "../SignalBits";
import { alertText, useAlerts } from "./useAlerts";
import type { Sides } from "./useStrategy";

const DEFAULT_WL = ["BTCUSDT", "ETHUSDT", "SOLUSDT", "BNBUSDT", "XRPUSDT", "AVAXUSDT", "LINKUSDT", "DOGEUSDT"];

interface Props {
  sym: string;
  coinName: string;
  modeId: ModeId;
  setModeId: (m: ModeId) => void;
  results: Partial<Record<ModeId, EngineResult>>;
  /** the picked mode as drawn on this chart (run on the chart's own candles, like the script) */
  main: EngineResult | null;
  loading: boolean;
  error: string | null;
  price: number | null;
  access: boolean;
  onPick: (s: string) => void;
  onAdd: () => void;
  tf: Tf;
  sides: Sides;
  setSides: (s: Sides) => void;
  /** Daily Break modes the owner allows for this viewer */
  modes?: ModeId[];
}

const Row = ({ a, b, cl }: { a: string; b: React.ReactNode; cl?: string }) => (
  <div style={{ display: "flex", justifyContent: "space-between", gap: 10, padding: "5px 0", borderBottom: "1px solid #1A1E2A", fontSize: 13 }}>
    <span className="mut">{a}</span>
    <span className={cl} style={{ textAlign: "right" }}>{b}</span>
  </div>
);

export default function SidePanel(p: Props) {
  const { prices, open24, toast } = useApp();
  const [wl, setWl] = useState<string[]>(DEFAULT_WL);
  const { alerts, remove } = useAlerts();
  const [calc, setCalc] = useState({ bal: 1000, mar: 100, lev: 10, fee: 0.02, risk: 1 });

  useEffect(() => {
    const read = () => {
      try {
        const v = JSON.parse(localStorage.getItem("db.wl") ?? "null");
        if (Array.isArray(v) && v.length) setWl(v);
      } catch {
        /* default */
      }
    };
    read();
    window.addEventListener("db-wl", read);
    return () => window.removeEventListener("db-wl", read);
  }, []);
  useEffect(() => {
    try {
      setCalc((c) => ({ ...c, ...JSON.parse(localStorage.getItem("db.calc") ?? "{}") }));
    } catch {
      /* default */
    }
  }, []);

  const r = p.main ?? p.results[p.modeId];
  const st = r?.status;
  const tr = st && !st.filtered ? st.trade : undefined;
  const gr = st && !st.filtered ? st.getReady : undefined;
  const levels = tr ? { entry: tr.entry, stop: tr.stop, tp1: tr.tp1, tp2: tr.tp2, split: tr.split } : gr ? { entry: gr.level, stop: gr.stop, tp1: gr.tp1, tp2: gr.tp2, split: gr.tp1 !== gr.tp2 } : null;
  const lastSig = r ? [...r.trades].reverse()[0] : undefined;
  const lastOk = r ? [...r.trades].reverse().find((t) => t.ok) : undefined;
  const side = (s: number) => (s === -1 ? "SHORT" : "LONG");

  return (
    <aside className="side">
      <div className="sec">
        <h3>
          Watchlist{" "}
          <button className="btn sm ghost" onClick={p.onAdd}>+ Add</button>
        </h3>
        <div className="wl">
          {wl.map((s) => {
            const px = prices[s];
            const o = open24[s];
            const ch = px && o ? (px / o - 1) * 100 : 0;
            return (
              <div key={s} style={{ display: "flex", alignItems: "center" }}>
                <button aria-current={s === p.sym} onClick={() => p.onPick(s)} style={{ flex: 1 }}>
                  <b>
                    {coinBySym(s).base}
                    <span className="mut" style={{ fontWeight: 400 }}>USDT</span>
                  </b>
                  <span className="p">{fmt(px)}</span>
                  <span className={`c ${ch >= 0 ? "up" : "dn"}`}>{px ? signedPct(ch) : ""}</span>
                </button>
                <button
                  className="star"
                  aria-label={`Remove ${s}`}
                  title="Remove from watchlist"
                  onClick={() => {
                    const n = wl.filter((x) => x !== s);
                    setWl(n);
                    localStorage.setItem("db.wl", JSON.stringify(n));
                  }}
                  style={{ width: 26, fontSize: 12 }}
                >
                  ✕
                </button>
              </div>
            );
          })}
        </div>
      </div>

      <div className="sec">
        <h3>
          Daily Break · {p.sym}
          {r && <span className="pill gold" style={{ fontSize: 11 }}>{r.mode.htfName} → {r.mode.ltfName}</span>}
        </h3>
        {!p.access ? (
          <p className="mut" style={{ margin: 0, fontSize: 14 }}>
            Signals, zones and the status panel are for members. <Link href="/">Start your free 1-day trial</Link>.
          </p>
        ) : (
          <>
            <div className="modepick" role="group" aria-label="Strategy mode">
              {MODES.filter((m) => !p.modes || p.modes.includes(m.id)).map((m) => (
                <button key={m.id} aria-pressed={m.id === p.modeId} onClick={() => p.setModeId(m.id)} title={m.tested}>
                  {m.name}
                </button>
              ))}
            </div>
            <div className="modepick" role="group" aria-label="Directions" style={{ marginTop: -4 }}>
              {(
                [
                  ["short", "Shorts"],
                  ["long", "Longs"],
                  ["both", "Both"],
                ] as const
              ).map(([v, l]) => (
                <button key={v} aria-pressed={p.sides === v} onClick={() => p.setSides(v)} title={v === "long" ? "Your script tested longs at 39%, so it has them off by default" : undefined}>
                  {l}
                </button>
              ))}
            </div>
            {p.loading && !r ? (
              <p className="mut" style={{ margin: 0, fontSize: 14 }}>
                <span className="spin" /> Running the strategy on live candles…
              </p>
            ) : p.error && !r ? (
              <p className="dn" style={{ margin: 0, fontSize: 14 }}>Could not load candles: {p.error}</p>
            ) : r ? (
              <>
                {r.mode.ltf !== p.tf && p.main && p.main !== p.results[p.modeId] && (
                  <p className="mut" style={{ fontSize: 12.5, margin: "0 0 6px" }}>
                    Like your script, this panel and the drawings use this chart&apos;s {p.tf} candles. Switch to {r.mode.ltfName} for this mode&apos;s real entries (the all-modes list below always uses them).
                  </p>
                )}
                <Row
                  a={`${r.mode.htfName} trend`}
                  b={r.lastBreak ? `${r.lastBreak.side === -1 ? "▼ broke DOWN" : "▲ broke UP"} · ${new Date(r.lastBreak.t).toLocaleDateString("en-AU", { day: "numeric", month: "short" })}` : "no break yet"}
                  cl={r.lastBreak?.side === -1 ? "dn" : r.lastBreak ? "up" : "mut"}
                />
                <Row a={`${r.mode.htfName} FVG`} b={r.lastFvg ? <>{fmt(r.lastFvg.lo)} – {fmt(r.lastFvg.hi)}<br /><small className="mut">{zoneStatusText(r.lastFvg, r.mode.ltfName)}</small></> : "none"} />
                <Row a={`${r.mode.htfName} OB`} b={r.lastOb ? <>{fmt(r.lastOb.lo)} – {fmt(r.lastOb.hi)}<br /><small className="mut">{zoneStatusText(r.lastOb, r.mode.ltfName)}</small></> : "none"} />
                <Row
                  a="Last signal"
                  b={lastSig ? <><b className={lastSig.ok ? (lastSig.side === -1 ? "dn" : "up") : "mut"}>{lastSig.ok ? side(lastSig.side) : `skipped ${side(lastSig.side)}`} {scoreLabel(lastSig.score)}</b> · {tStr(lastSig.t)}</> : "none yet"}
                />
                {lastOk && <Row a="Last trade" b={<>{tradeStatusText(lastOk)}<br /><small className="mut">{side(lastOk.side)} {scoreLabel(lastOk.score)} · {tStr(lastOk.t)}</small></>} cl={lastOk.status === "stop" ? "dn" : lastOk.status === "open" ? "" : "up"} />}
                <Row a="Now" b={st?.text ?? "—"} cl={st?.kind === "trade" ? "up" : st?.kind === "getReady" ? "" : "mut"} />
                {tr && p.price !== null && (
                  <Row a="Live result" b={<b className={liveR(tr, p.price) >= 0 ? "up" : "dn"}>{liveR(tr, p.price) >= 0 ? "+" : ""}{liveR(tr, p.price).toFixed(2)}R</b>} />
                )}
                {(tr || gr) && (
                  <details style={{ fontSize: 12.5, marginTop: 6 }}>
                    <summary className="mut" style={{ cursor: "pointer" }}>Why this score</summary>
                    <div className="mut" style={{ whiteSpace: "pre-line", marginTop: 4 }}>{scoreLines((tr ?? gr)!.score, (tr ?? gr)!.side).join("\n")}</div>
                  </details>
                )}
                {levels && (
                  <>
                    <div style={{ marginTop: 12 }}>
                      <Lv4 s={levels} />
                    </div>
                    {gr && !tr && <p className="mut" style={{ fontSize: 12.5, margin: "6px 0 0" }}>GET READY: limit at the {gr.levelKind} retest. Cancelled if not filled by {tStr(gr.until)}.</p>}
                    <button
                      className="btn sm"
                      style={{ marginTop: 12, width: "100%" }}
                      onClick={() => copy(`${p.sym} ${side((tr ?? gr)!.side)} entry ${plain(levels.entry)} SL ${plain(levels.stop)} TP1 ${plain(levels.tp1)} TP2 ${plain(levels.tp2)}`, toast)}
                    >
                      Copy levels for my exchange
                    </button>
                  </>
                )}
              </>
            ) : null}

            <h3 style={{ marginTop: 18 }}>All modes</h3>
            {MODES.filter((m) => !p.modes || p.modes.includes(m.id)).map((m) => {
              const s = p.results[m.id]?.status;
              const icon = !s ? "·" : s.kind === "trade" ? "●" : s.kind === "getReady" ? "◐" : s.kind === "inZone" ? "○" : "·";
              const live = s?.trade && p.price !== null ? liveR(s.trade, p.price) : null;
              const z = s?.zone;
              const away = z && p.price ? Math.max(0, (s!.side === -1 ? z.lo - p.price : p.price - z.hi) / p.price) * 100 : null;
              const detail = !s
                ? ""
                : s.kind === "trade" && s.trade
                  ? `entry ${fmt(s.trade.entry)} · SL ${s.trade.hit1T !== null ? "BE" : fmt(s.trade.stop)} · ${scoreLabel(s.trade.score)}`
                  : s.kind === "getReady" && s.getReady
                    ? `limit ${fmt(s.getReady.level)} · SL ${fmt(s.getReady.stop)} · ${scoreLabel(s.getReady.score)}`
                    : [
                        z ? `zone ${fmt(z.lo)}–${fmt(z.hi)}` : "",
                        s.kind === "inZone" ? `watching ${m.ltfName} rejection` : away !== null && s.kind === "waiting" ? `${away.toFixed(2)}% away` : "",
                        s.last ? `last ${s.last.r > 0 ? "✓ +" : s.last.r < 0 ? "✗ " : ""}${s.last.r.toFixed(1)}R ${ago(s.last.t)}` : "",
                      ]
                        .filter(Boolean)
                        .join(" · ");
              return (
                <button
                  key={m.id}
                  onClick={() => p.setModeId(m.id)}
                  style={{ display: "grid", gridTemplateColumns: "86px 14px minmax(0,1fr) auto", gap: 6, alignItems: "start", fontSize: 12.5, padding: "4px 0", width: "100%", background: "none", border: 0, textAlign: "left" }}
                >
                  <span>{m.name}</span>
                  <span className={icon === "●" && !s?.filtered ? (s?.side === -1 ? "dn" : "up") : "mut"} style={icon === "◐" ? { color: "var(--gold)" } : undefined}>{icon}</span>
                  <span>
                    <span className={s && (s.kind === "trade" || s.kind === "getReady") && !s.filtered ? (s.side === -1 ? "dn" : "up") : "mut"}>{s ? s.text : p.loading ? "loading…" : "—"}</span>
                    {detail && <small className="mut" style={{ display: "block", fontSize: 11 }}>{detail}</small>}
                  </span>
                  <span className={`mono ${live !== null ? (live >= 0 ? "up" : "dn") : "mut"}`} style={{ fontSize: 11 }}>
                    {live !== null ? `${live >= 0 ? "+" : ""}${live.toFixed(2)}R` : m.visualOnly ? "visual" : ""}
                  </span>
                </button>
              );
            })}
            <p className="mock" style={{ margin: "6px 0 0" }}>
              Worked out live from exchange candles. {p.sides === "short" ? "Shorts only (your script's default)." : p.sides === "long" ? "Longs only." : "Shorts and longs, like your TradingView with “Long setups” on."}
            </p>

            <h3 style={{ marginTop: 18 }}>Position calculator</h3>
            <div className="grid2" style={{ gap: 8 }}>
              {(
                [
                  ["bal", "Balance $"],
                  ["mar", "Margin $"],
                  ["lev", "Leverage x"],
                  ["fee", "Fee % per side"],
                  ["risk", "Risk % per trade"],
                ] as const
              ).map(([k, l]) => (
                <label className="l" style={{ fontSize: 12 }} key={k}>
                  {l}
                  <input
                    className="f mono"
                    inputMode="decimal"
                    defaultValue={calc[k]}
                    onChange={(e) => {
                      const v = parseFloat(e.target.value);
                      if (v > 0) {
                        const n = { ...calc, [k]: v };
                        setCalc(n);
                        localStorage.setItem("db.calc", JSON.stringify(n));
                      }
                    }}
                    style={{ minHeight: 36, fontSize: 14 }}
                  />
                </label>
              ))}
            </div>
            {levels ? <CalcOut levels={levels} c={calc} base={coinBySym(p.sym).base} /> : <p className="mut" style={{ fontSize: 13, margin: "8px 0 0" }}>Shows the numbers when there is an active trade or a GET READY on this mode.</p>}
          </>
        )}
      </div>

      <div className="sec">
        <h3>My alerts</h3>
        {alerts.length ? (
          alerts.map((a) => (
            <div key={a.id} style={{ display: "flex", alignItems: "center", gap: 8, padding: "7px 0", borderBottom: "1px solid #1A1E2A", fontSize: 13.5 }}>
              <b style={{ width: 62 }}>{coinBySym(a.symbol).base}</b>
              <span style={{ flex: 1 }} className={a.triggered_at ? "mut" : ""}>
                {alertText(a)}
                {a.triggered_at ? " · triggered" : ""}
                <br />
                <small className="mut">{a.channels}</small>
              </span>
              <button className="star" aria-label="Delete alert" onClick={() => remove(a.id)}>✕</button>
            </div>
          ))
        ) : (
          <p className="mut" style={{ margin: 0, fontSize: 14 }}>No alerts yet. Use the Alert button above the chart.</p>
        )}
      </div>
      <p className="mut" style={{ fontSize: 12, padding: "0 14px 14px", margin: 0 }}>{COINS.length}+ coins · search any Binance perpetual</p>
    </aside>
  );
}

function CalcOut({ levels, c, base }: { levels: { entry: number; stop: number; tp1: number; tp2: number; split: boolean }; c: { bal: number; mar: number; lev: number; fee: number; risk: number }; base: string }) {
  const short = levels.stop > levels.entry;
  const r = Math.abs(levels.entry - levels.stop);
  const nt = c.mar * c.lev;
  const q = nt / levels.entry;
  const fee = ((nt * c.fee) / 100) * 2;
  const loss = q * r + fee;
  const t1 = levels.split ? 0.5 * q * Math.abs(levels.tp1 - levels.entry) - fee : q * Math.abs(levels.tp2 - levels.entry) - fee;
  const t2 = levels.split ? 0.5 * q * Math.abs(levels.tp1 - levels.entry) + 0.5 * q * Math.abs(levels.tp2 - levels.entry) - fee : t1;
  const liq = short ? levels.entry * (1 + 1 / c.lev - 0.005) : levels.entry * (1 - 1 / c.lev + 0.005);
  const liqBad = short ? liq <= levels.stop : liq >= levels.stop;
  const riskUsd = (c.bal * c.risk) / 100;
  const sugMargin = (riskUsd / (r / levels.entry + (c.fee / 100) * 2)) / c.lev;
  const row = (a: string, b: string, cl = "") => (
    <div style={{ display: "flex", justifyContent: "space-between", gap: 8, padding: "4px 0", fontSize: 13 }}>
      <span className="mut">{a}</span>
      <b className={`mono ${cl}`}>{b}</b>
    </div>
  );
  return (
    <div style={{ marginTop: 8 }}>
      {row("Position size", `${usd(nt)} · ${q.toPrecision(4)} ${base}`)}
      {row("If stopped out", `${usd(-loss)} (${((loss / c.bal) * 100).toFixed(1)}% of balance)`, "dn")}
      {levels.split ? row("TP1 then entry", usd(t1), "up") : null}
      {row(levels.split ? "TP1 + TP2" : "Target", usd(t2), "up")}
      {row("Fees (in + out)", usd(fee))}
      {row("Liquidation (est.)", fmt(liq), liqBad ? "dn" : "")}
      {liqBad && <p className="dn" style={{ fontSize: 12.5, margin: "2px 0" }}>Liquidation comes before your stop. Use less leverage.</p>}
      {row(`Margin for ${c.risk}% risk`, usd(sugMargin))}
    </div>
  );
}
