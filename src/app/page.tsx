"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import Globe from "@/components/Globe";
import { useApp } from "@/components/AppProvider";
import { sb, supabaseReady } from "@/lib/supabase/browser";
import { useSignals } from "@/lib/useSignals";
import { Lv4, SideP, statusText } from "@/components/SignalBits";
import { fmt, tStr } from "@/lib/format";
import MarketPulse from "@/components/MarketPulse";

const SAMPLE: [string, number][] = [
  ["Australia", 128], ["United States", 96], ["United Kingdom", 74], ["India", 52], ["Germany", 41], ["Canada", 37], ["UAE", 33], ["Nigeria", 31],
  ["Brazil", 29], ["Philippines", 27], ["Japan", 24], ["Singapore", 22],
];

export default function Home() {
  const router = useRouter();
  const { toast, session, prices } = useApp();
  const [countries, setCountries] = useState<[string, number][] | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const { signals, loading } = useSignals();
  const hero = signals.find((s) => s.status === "open" || s.status === "tp1") ?? signals[0];

  useEffect(() => {
    const c = sb();
    if (!c) return;
    c.rpc("member_countries").then(({ data }) => {
      if (data) setCountries((data as { country: string; members: number }[]).map((r) => [r.country, Number(r.members)]));
    });
  }, []);

  const real = countries && countries.reduce((a, c) => a + c[1], 0) > 0;
  const list = real ? countries! : SAMPLE;
  const total = list.reduce((a, c) => a + c[1], 0);

  async function signup(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const name = String(f.get("n") ?? "").trim();
    const email = String(f.get("e") ?? "").trim();
    const password = String(f.get("p") ?? "");
    const c = sb();
    if (!c) {
      toast(`Welcome, ${name}`, "Accounts switch on once Supabase is connected. Opening the live chart.");
      setTimeout(() => router.push("/chart"), 800);
      return;
    }
    setBusy(true);
    setMsg(null);
    let country: string | null = null;
    try {
      country = (await (await fetch("/api/geo")).json()).country;
    } catch {
      /* not important */
    }
    const { data, error } = await c.auth.signUp({ email, password, options: { data: { name, country } } });
    setBusy(false);
    if (error) {
      setMsg(error.message);
      return;
    }
    if (!data.session) {
      setMsg("Check your email and click the link to finish signing up. Then come back and sign in.");
      return;
    }
    toast(`Welcome, ${name}`, "Your 1-day free trial has started. Opening the live chart.");
    setTimeout(() => router.push("/chart"), 900);
  }

  return (
    <div id="v-home">
      <div className="hero">
        <div className="aurora" aria-hidden="true"><i /><i /><i /></div>
        <div>
          <span className="eyebrow">Crypto futures signals · any exchange</span>
          <h1 style={{ marginTop: 18 }}>Trade with members around the world. <span className="grad">Clear signals, on any exchange.</span></h1>
          <p className="lede">
            Every Daily Break setup comes with entry, stop and two targets, drawn on a live chart with pro drawing tools. Alerts reach you in the app and on
            Telegram, and the community is there when you have questions.
          </p>
          {session ? (
            <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
              <Link className="btn gold" href="/chart">Open the live chart</Link>
              <Link className="btn" href="/signals">See signals</Link>
            </div>
          ) : (
            <form className="signup" onSubmit={signup} style={supabaseReady ? { gridTemplateColumns: "repeat(3,minmax(0,1fr))" } : undefined}>
              <label className="l">
                Name
                <input className="f" name="n" required autoComplete="name" />
              </label>
              <label className="l">
                Email
                <input className="f" name="e" type="email" required autoComplete="email" />
              </label>
              {supabaseReady && (
                <label className="l">
                  Password
                  <input className="f" name="p" type="password" required minLength={8} autoComplete="new-password" />
                </label>
              )}
              <button className="btn gold" disabled={busy} style={supabaseReady ? { gridColumn: "1 / -1", justifySelf: "start" } : undefined}>
                {busy ? <span className="spin" /> : null} Start 1-day free trial
              </button>
            </form>
          )}
          {msg && <p className="notice" style={{ marginTop: 12 }}>{msg}</p>}
          {!session && (
            <p className="mut" style={{ fontSize: 13.5, margin: "12px 0 0" }}>
              One day of full Pro access. No card needed. {supabaseReady && <>Already a member? <Link href="/login">Sign in</Link></>}
            </p>
          )}
          <p className="mock" style={{ marginTop: 18 }}>Test version: live prices are real, payments are not switched on yet.</p>
        </div>
        <div className="globecard">
          <Globe total={total} label={real ? "members trading right now" : "sample members"} />
          <div className="chips">
            {[...list].sort((a, b) => b[1] - a[1]).slice(0, 18).map(([n, c], i) => (
              <span key={n} className={`chip${i < 3 ? " hot" : ""}`}>{n} · {c}</span>
            ))}
          </div>
          <p className="mock" style={{ textAlign: "center", margin: 0 }}>
            {real ? "Real member counts by country. Drag the globe to spin it." : "Sample numbers until members sign up. Drag the globe to spin it."}
          </p>
        </div>
      </div>
      <div className="rule" />
      <div className="wrap">
        <MarketPulse />
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(300px,1fr))", gap: 24, alignItems: "center", marginBottom: 28 }}>
          <div>
            <h2 style={{ fontSize: "clamp(28px,3vw,40px)" }}>Latest signal</h2>
            <p className="mut" style={{ margin: "10px 0 18px", maxWidth: 460 }}>
              Each setup arrives with an entry, a stop and two targets. Copy the levels into Binance, Bybit, MEXC or whichever exchange you use.
            </p>
            <Link className="btn" href="/signals">See all signals</Link>
          </div>
          <div className="sigcard">
            {hero ? (
              <>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                    <b style={{ fontSize: 20 }}>{hero.sym}</b>
                    <SideP side={hero.side} />
                  </div>
                  <span className="mut" style={{ fontSize: 13 }}>{hero.modeName} · {tStr(hero.openedAt)}</span>
                </div>
                <div className="mut" style={{ marginTop: 6, fontSize: 13 }}>{statusText(hero)}</div>
                <div style={{ marginTop: 16 }}>
                  <Lv4 s={hero} />
                </div>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 16, gap: 10, flexWrap: "wrap" }}>
                  <span className="mono livebadge">{hero.sym} {fmt(prices[hero.sym])}</span>
                  <Link className="btn sm gold" href={`/chart?sym=${hero.sym}&mode=${hero.mode}`}>View on chart</Link>
                </div>
              </>
            ) : (
              <p className="mut" style={{ margin: 0 }}>{loading ? "Looking for the latest Daily Break signal…" : "No signal yet. The scanner checks the market every few minutes."}</p>
            )}
          </div>
        </div>
        <div className="grid3">
          <div className="panel feat">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M4 19V5M4 19h16" /><path d="M7 15l4-5 3 3 5-7" /></svg>
            <h3>A chart you&apos;ll enjoy</h3>
            <p>Every coin, every timeframe from 1 minute to 1 month, trend lines, Fibonacci, boxes and position tools.</p>
          </div>
          <div className="panel feat">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M12 3v18M5 8h14M7 14h10" /></svg>
            <h3>Levels, not guesswork</h3>
            <p>Each signal gives an entry, a stop and two targets, ready for any exchange.</p>
          </div>
          <div className="panel feat">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M4 5h16v10H9l-5 4z" /></svg>
            <h3>Alerts and a community</h3>
            <p>Alerts when a signal opens or hits a target, plus a members&apos; room for questions and lessons.</p>
          </div>
        </div>
        <div className="panel pad" style={{ marginTop: 20, display: "flex", flexWrap: "wrap", gap: 20, justifyContent: "space-between", alignItems: "center" }}>
          <div style={{ flex: "1 1 420px" }}>
            <h2 style={{ fontSize: 30 }}>An honest track record</h2>
            <p className="mut" style={{ margin: "8px 0 0" }}>
              Every signal is saved with its time, wins and losses alike. Only signals found after the scanner went live are counted, never back-filled.
            </p>
          </div>
          <Link className="btn" href="/signals">See the signal log</Link>
        </div>
      </div>
      <footer>
        General information only, not personal financial advice. Crypto futures are high risk and you can lose more than you expect. Licence details to be added
        after legal advice.
        <br />
        Prices from Binance and Bybit public data. Charts by <a href="https://www.tradingview.com/lightweight-charts/">TradingView Lightweight Charts</a>.
      </footer>
    </div>
  );
}
