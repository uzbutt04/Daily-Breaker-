"use client";
import Link from "next/link";
import { useState } from "react";
import { useApp } from "@/components/AppProvider";
import { useSignals } from "@/lib/useSignals";
import { isLive } from "@/lib/signal";
import { Lv4, SideP, copy, copyText, statusText } from "@/components/SignalBits";
import { fmt, signedR, tStr } from "@/lib/format";

export default function SignalsPage() {
  const { toast, access, session, testMode } = useApp();
  const { signals, setups, loading, error, from } = useSignals();
  const [tab, setTab] = useState<"Live" | "Closed" | "All">("Live");
  const list = signals.filter((s) => tab === "All" || (tab === "Live") === isLive(s));
  const closed = signals.filter((s) => s.resultR !== null);
  const totalR = closed.reduce((a, s) => a + (s.resultR ?? 0), 0);
  const wins = closed.filter((s) => (s.resultR ?? 0) > 0).length;

  return (
    <div className="wrap">
      <div className="ttl">
        <div>
          <h1>Signals</h1>
          <p>Entry, stop and targets for every setup. Use them on any exchange.</p>
        </div>
        <div className="tabs">
          {(["Live", "Closed", "All"] as const).map((t) => (
            <button key={t} aria-pressed={tab === t} onClick={() => setTab(t)}>{t}</button>
          ))}
        </div>
      </div>

      {from === "live" && (
        <p className="notice" style={{ marginBottom: 16 }}>
          <b>Test mode.</b> These are worked out right now from the last few weeks of real candles on {12} coins (Daily → 1H, 4H → 1H and Daily → 15m, score 4+ and
          delta on your side). Once the database is connected, only signals found from then on are saved, so the log becomes a true forward test.
        </p>
      )}
      {!testMode && !access && (
        <p className="notice" style={{ marginBottom: 16 }}>
          <b>You&apos;re seeing signals 24 hours late.</b> {session ? <Link href="/pricing">Choose a plan</Link> : <Link href="/">Start the free 1-day trial</Link>} to get them the moment they trigger.
        </p>
      )}
      {error && <p className="notice dn" style={{ marginBottom: 16 }}>Could not load signals: {error}</p>}

      {access && setups.length > 0 && tab !== "Closed" && (
        <>
          <h2 style={{ fontSize: 24, margin: "0 0 12px" }}>Setups forming</h2>
          <div className="scards" style={{ marginBottom: 24 }}>
            {setups.map((s) => (
              <div className="panel scard" key={s.key} style={{ borderColor: "#5C4A22" }}>
                <div className="row">
                  <b style={{ fontSize: 18 }}>{s.sym}</b>
                  <SideP side={s.side} />
                  <span className="pill gold">GET READY {s.scoreText}</span>
                  <span className="mut" style={{ fontSize: 13, marginLeft: "auto" }}>{s.modeName}</span>
                </div>
                <Lv4 s={{ entry: s.level, stop: s.stop, tp1: s.tp1, tp2: s.tp2, split: s.tp1 !== s.tp2 }} />
                <div className="row">
                  <span className="mut" style={{ fontSize: 12.5 }}>Limit order at the retest. Cancelled if not filled by {tStr(s.until)}.</span>
                  <Link className="btn sm" style={{ marginLeft: "auto" }} href={`/chart?sym=${s.sym}&mode=${s.mode}`}>Open chart</Link>
                </div>
              </div>
            ))}
          </div>
        </>
      )}

      <div className="scards">
        {loading && !signals.length ? (
          <p className="mut"><span className="spin" /> Scanning the market for Daily Break signals…</p>
        ) : list.length ? (
          list.slice(0, 30).map((s) => (
            <div className="panel scard" key={s.id}>
              <div className="row">
                <b style={{ fontSize: 18 }}>{s.sym}</b>
                <SideP side={s.side} />
                <span className="mut" style={{ fontSize: 13 }}>{s.modeName} · {tStr(s.openedAt)}</span>
                <span className="pill" style={{ marginLeft: "auto" }}>{statusText(s)}</span>
              </div>
              <Lv4 s={s} />
              {s.note && <p className="mut" style={{ margin: 0, fontSize: 13.5 }}>{s.note}</p>}
              <div className="row">
                <span className="mut" style={{ fontSize: 12.5 }}>{s.source === "manual" ? "Manual · Owner" : `Auto · Daily Break${s.scoreText ? ` · ${s.scoreText}` : ""}`}</span>
                <Link className="btn sm" style={{ marginLeft: "auto" }} href={`/chart?sym=${s.sym}${s.mode !== "manual" ? `&mode=${s.mode}` : ""}`}>Open chart</Link>
                <button className="btn sm ghost" onClick={() => copy(copyText(s), toast)}>Copy levels</button>
              </div>
            </div>
          ))
        ) : (
          <p className="mut">{tab === "Live" ? "No live signals right now. The scanner checks every few minutes." : "Nothing here yet."}</p>
        )}
      </div>

      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", gap: 12, flexWrap: "wrap", margin: "34px 0 12px" }}>
        <h2 style={{ fontSize: 28 }}>Signal log</h2>
        {closed.length > 0 && (
          <span className="mut" style={{ fontSize: 14 }}>
            {closed.length} closed · {wins} won · total <b className={totalR >= 0 ? "up" : "dn"}>{signedR(totalR)}</b> before fees
          </span>
        )}
      </div>
      <div className="panel scroll">
        <table className="t" style={{ minWidth: 760 }}>
          <thead>
            <tr>
              <th>Pair</th>
              <th>Side</th>
              <th>Mode</th>
              <th>Opened</th>
              <th className="n">Entry</th>
              <th className="n">Stop</th>
              <th className="n">Target 2</th>
              <th>Status</th>
              <th className="n">Result</th>
            </tr>
          </thead>
          <tbody>
            {signals.map((s) => (
              <tr key={s.id}>
                <td><b>{s.sym}</b></td>
                <td><SideP side={s.side} /></td>
                <td className="mut">{s.modeName}</td>
                <td className="mut">{tStr(s.openedAt)}</td>
                <td className="n">{fmt(s.entry)}</td>
                <td className="n">{fmt(s.stop)}</td>
                <td className="n">{fmt(s.tp2)}</td>
                <td>{statusText(s)}</td>
                <td className={`n ${s.resultR === null ? "mut" : s.resultR > 0 ? "up" : s.resultR < 0 ? "dn" : "mut"}`}>{s.resultR === null ? "Open" : signedR(s.resultR)}</td>
              </tr>
            ))}
            {!signals.length && !loading && (
              <tr><td colSpan={9} className="mut">No signals yet.</td></tr>
            )}
          </tbody>
        </table>
      </div>
      <p className="mock" style={{ marginTop: 12 }}>Results in R (risk units), before fees. Not financial advice.</p>
    </div>
  );
}
