"use client";
import { useCallback, useEffect, useState } from "react";
import { useApp, type Profile } from "@/components/AppProvider";
import { sb, supabaseSetupProblem } from "@/lib/supabase/browser";
import StrategyForm from "@/components/StrategyForm";
import { cleanSettings, SCRIPT_DEFAULTS } from "@/lib/stratSettings";
import { SIGNAL_MODES, modeById } from "@/lib/engine/modes";
import { EXIT_LABEL } from "@/lib/engine/types";
import { COINS } from "@/lib/coins";
import { fmt, plain, signedR, tStr, ago } from "@/lib/format";
import { rowToSignal, type Signal } from "@/lib/signal";
import { SideP } from "@/components/SignalBits";
import { useIndicatorLib } from "@/lib/indicators";
import { MODES } from "@/lib/engine/modes";

const TABS = [
  ["overview", "Overview"],
  ["members", "Members"],
  ["signals", "Signals"],
  ["strategies", "Strategies"],
  ["access", "Indicators & modes"],
  ["notify", "Notifications"],
  ["community", "Community"],
] as const;
type Tab = (typeof TABS)[number][0];

const Sw = ({ on, label, onClick }: { on: boolean; label: string; onClick: () => void }) => <button className="sw" role="switch" aria-checked={on} aria-label={label} onClick={onClick} />;

export default function Console() {
  const { isOwner, testMode, profile, session, toast, prices, accountProblem, refreshProfile } = useApp();
  const c = sb();
  const [tab, setTab] = useState<Tab>("overview");
  const [members, setMembers] = useState<Profile[]>([]);
  const [sigs, setSigs] = useState<Signal[]>([]);
  const [settings, setSettings] = useState<Record<string, unknown>>({});
  const [notes, setNotes] = useState<{ id: number; title: string; body: string; audience: string; created_at: string; user_id: string | null }[]>([]);
  const [chans, setChans] = useState<{ id: string; name: string; description: string; read_only: boolean }[]>([]);
  const [q, setQ] = useState("");
  const [scanBusy, setScanBusy] = useState(false);
  const lib = useIndicatorLib(true);

  const reload = useCallback(async () => {
    if (!c) return;
    const [m, s, st, n, ch] = await Promise.all([
      c.from("profiles").select("*").order("created_at", { ascending: false }),
      c.from("signals").select("*").order("opened_at", { ascending: false }).limit(300),
      c.from("settings").select("*"),
      c.from("notifications").select("*").order("created_at", { ascending: false }).limit(40),
      c.from("channels").select("*").order("sort"),
    ]);
    setMembers((m.data as Profile[]) ?? []);
    setSigs((s.data ?? []).map(rowToSignal));
    setSettings(Object.fromEntries((st.data ?? []).map((r) => [r.key, r.value])));
    setNotes(n.data ?? []);
    setChans(ch.data ?? []);
  }, [c]);
  useEffect(() => {
    if (isOwner && session) reload();
  }, [isOwner, session, reload]);

  if (testMode)
    return (
      <div className="wrap">
        <div className="ttl"><div><h1>Owner console</h1><p>Members, signals, strategies, notifications and the community.</p></div></div>
        {supabaseSetupProblem && <p className="notice dn" style={{ marginBottom: 12 }}><b>Supabase setting problem:</b> {supabaseSetupProblem} Fix it in Vercel → Settings → Environment Variables, then Redeploy.</p>}
        <p className="notice">
          <b>Test mode.</b> The console needs the database. Follow step 2 of SETUP.md to connect Supabase, then sign up on the home page. The first person to sign
          up becomes the owner, so do it yourself first.
        </p>
      </div>
    );
  if (!session || !isOwner)
    return (
      <div className="wrap">
        <p className="notice">Only the owner can open the console.</p>
        {session && (
          <div className="card" style={{ marginTop: 12, padding: 16 }}>
            <b>Account check</b>
            <p className="mut" style={{ fontSize: 14 }}>
              Signed in as {session.user.email}. Role: {profile ? profile.role : "no profile found"}.
            </p>
            {accountProblem && <p className="notice dn">{accountProblem}</p>}
            <button className="btn sm" onClick={() => refreshProfile()}>Check again</button>
          </div>
        )}
      </div>
    );

  const setSetting = async (key: string, value: unknown) => {
    await c!.from("settings").upsert({ key, value });
    setSettings((s) => ({ ...s, [key]: value }));
  };
  const token = async () => (await c!.auth.getSession()).data.session?.access_token;
  const announce = async (s: Signal) => {
    const side = s.side === -1 ? "SHORT" : "LONG";
    await c!.from("messages").insert({ channel: "signals", user_id: profile!.id, author: profile!.name, role: "Owner", body: `New signal · ${s.sym} ${side}${s.note ? `. ${s.note}` : ""}`, signal_id: s.dbId });
    await c!.from("notifications").insert({ title: `New signal: ${s.sym} ${side.toLowerCase()}`, body: `Entry ${fmt(s.entry)} · Stop ${fmt(s.stop)} · TP1 ${fmt(s.tp1)} · TP2 ${fmt(s.tp2)}` });
  };

  const pending = sigs.filter((s) => !s.approved && s.status !== "cancelled");
  const live = sigs.filter((s) => s.approved);
  const closed = live.filter((s) => s.resultR !== null);
  const paying = members.filter((m) => m.plan !== "Free" && m.status === "Active" && m.role !== "owner");
  const autoMode = (settings.auto_mode as string) ?? "approve";
  const strat = (settings.strategies as Record<string, boolean>) ?? {};
  const sigOpts = cleanSettings(settings.signal_opts, {
    ...SCRIPT_DEFAULTS,
    shorts: settings.sides !== "long",
    longs: settings.sides === "long" || settings.sides === "both",
  });
  const sidesNow = sigOpts.shorts && sigOpts.longs ? "both" : sigOpts.longs ? "long" : "short";
  const muted = (settings.muted as string[]) ?? [];

  return (
    <div className="wrap">
      <div className="ttl">
        <div>
          <h1>Owner console</h1>
          <p>Only you see this. Manage members, signals, strategies, notifications and the community.</p>
        </div>
        <button
          className="btn"
          disabled={scanBusy}
          onClick={async () => {
            setScanBusy(true);
            const r = await fetch("/api/scan", { headers: { authorization: `Bearer ${await token()}` } });
            const j = await r.json();
            setScanBusy(false);
            toast(j.ok ? "Scan finished" : "Scan failed", j.ok ? `${j.log.length ? j.log.join(" · ") : "No new signals"}${j.errors.length ? ` · ${j.errors.length} coin errors` : ""}` : j.error);
            reload();
          }}
        >
          {scanBusy && <span className="spin" />} Run the scanner now
        </button>
      </div>
      <div className="admin">
        <div className="panel atabs" role="tablist" aria-label="Console sections">
          {TABS.map(([k, n]) => (
            <button key={k} role="tab" aria-current={tab === k} aria-selected={tab === k} onClick={() => setTab(k)}>
              {n}
              {k === "signals" && pending.length > 0 && <span className="pill gold" style={{ marginLeft: "auto", padding: "0 7px" }}>{pending.length}</span>}
            </button>
          ))}
        </div>
        <div>
          {tab === "overview" && (
            <div className="apane on">
              <h2>Overview</h2>
              <div className="kpis">
                <div className="kpi"><span>Members</span><b>{members.length}</b></div>
                <div className="kpi"><span>Paying</span><b>{paying.length}</b></div>
                <div className="kpi"><span>On trial</span><b>{members.filter((m) => m.status === "Trial" && Date.parse(m.trial_ends_at) > Date.now()).length}</b></div>
                <div className="kpi"><span>Signals waiting for you</span><b>{pending.length}</b></div>
                <div className="kpi"><span>Forward-test result</span><b className={closed.reduce((a, s) => a + (s.resultR ?? 0), 0) >= 0 ? "up" : "dn"}>{signedR(closed.reduce((a, s) => a + (s.resultR ?? 0), 0))}</b></div>
              </div>
              <p className="mock">{closed.length} closed signals, {closed.filter((s) => (s.resultR ?? 0) > 0).length} winners, before fees. Payments (Stripe) are not switched on yet.</p>
              <div className="panel">
                <div className="sec" style={{ border: 0 }}>
                  <h3>Recent activity</h3>
                  {notes.slice(0, 8).map((n) => (
                    <div className="nitem" style={{ padding: "8px 0" }} key={n.id}>{n.title}<small>{ago(Date.parse(n.created_at))}</small></div>
                  ))}
                  {!notes.length && <p className="mut" style={{ margin: 0 }}>Nothing yet.</p>}
                </div>
              </div>
            </div>
          )}

          {tab === "members" && (
            <div className="apane on">
              <h2>Members</h2>
              <form
                className="panel pad"
                style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(170px,1fr))", gap: 10, alignItems: "end" }}
                onSubmit={async (e) => {
                  e.preventDefault();
                  const f = new FormData(e.currentTarget);
                  const r = await fetch("/api/admin/members", { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${await token()}` }, body: JSON.stringify({ name: f.get("n"), email: f.get("e"), plan: f.get("p") }) });
                  const j = await r.json();
                  if (!j.ok) return toast("Could not add", j.error);
                  toast("Member added", `Give them this one-time password: ${j.password}`);
                  e.currentTarget.reset();
                  reload();
                }}
              >
                <label className="l">Name<input className="f" name="n" required /></label>
                <label className="l">Email<input className="f" name="e" type="email" required /></label>
                <label className="l">Plan<select className="f" name="p" defaultValue="Pro"><option>Free</option><option>Pro</option><option>Elite</option></select></label>
                <button className="btn gold">Add member</button>
              </form>
              <input className="f" placeholder="Search members" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search members" />
              <div className="panel scroll">
                <table className="t" style={{ minWidth: 820 }}>
                  <thead><tr><th>Name</th><th>Email</th><th>Country</th><th>Plan</th><th>Status</th><th>Joined</th><th></th></tr></thead>
                  <tbody>
                    {members
                      .filter((m) => !q || `${m.name}${m.email}`.toLowerCase().includes(q.toLowerCase()))
                      .map((m) => (
                        <tr key={m.id}>
                          <td><b>{m.name}</b> {m.role === "owner" && <span className="pill gold">Owner</span>}</td>
                          <td className="mut">{m.email}</td>
                          <td className="mut">{m.country ?? "—"}</td>
                          <td>
                            <select className="f" style={{ width: "auto", minHeight: 36, fontSize: 14 }} value={m.plan} onChange={async (e) => { await c!.from("profiles").update({ plan: e.target.value }).eq("id", m.id); reload(); }} aria-label={`Plan for ${m.name}`}>
                              <option>Free</option><option>Pro</option><option>Elite</option>
                            </select>
                          </td>
                          <td>
                            <span className={`pill${m.status === "Suspended" ? " short" : m.status === "Trial" ? " gold" : ""}`}>
                              {m.status}{m.status === "Trial" ? (Date.parse(m.trial_ends_at) > Date.now() ? "" : " ended") : ""}
                            </span>
                          </td>
                          <td className="mut">{new Date(m.created_at).toLocaleDateString("en-AU", { day: "numeric", month: "short" })}</td>
                          <td style={{ whiteSpace: "nowrap", textAlign: "right" }}>
                            {m.role !== "owner" && (
                              <>
                                {m.status !== "Active" && <button className="btn sm" onClick={async () => { await c!.from("profiles").update({ status: "Active" }).eq("id", m.id); toast(`${m.name} is now active`); reload(); }}>Activate</button>}{" "}
                                <button className="btn sm ghost" onClick={async () => { await c!.from("profiles").update({ status: m.status === "Suspended" ? "Active" : "Suspended" }).eq("id", m.id); reload(); }}>{m.status === "Suspended" ? "Restore" : "Suspend"}</button>{" "}
                                <button className="btn sm ghost" onClick={() => setSetting("muted", muted.includes(m.id) ? muted.filter((x) => x !== m.id) : [...muted, m.id])}>{muted.includes(m.id) ? "Unmute" : "Mute"}</button>{" "}
                                <button
                                  className="btn sm danger"
                                  onClick={async () => {
                                    if (!confirm(`Remove ${m.name}? Their account is deleted.`)) return;
                                    const r = await fetch("/api/admin/members", { method: "DELETE", headers: { "content-type": "application/json", authorization: `Bearer ${await token()}` }, body: JSON.stringify({ id: m.id }) });
                                    const j = await r.json();
                                    toast(j.ok ? `Removed ${m.name}` : "Could not remove", j.error);
                                    reload();
                                  }}
                                >
                                  Remove
                                </button>
                              </>
                            )}
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
              <p className="mock">Activate = mark as paid by hand (until Stripe is added). Trials end 24 hours after sign-up.</p>
            </div>
          )}

          {tab === "signals" && (
            <div className="apane on">
              <h2>Signals</h2>
              <div className="panel pad" style={{ display: "flex", flexWrap: "wrap", gap: 14, alignItems: "center", justifyContent: "space-between" }}>
                <div>
                  <b>Automatic signals</b>
                  <div className="mut" style={{ fontSize: 14 }}>What happens when the scanner finds a trade</div>
                </div>
                <div className="tabs">
                  {[["auto", "Send automatically"], ["approve", "I approve first"], ["off", "Off (manual only)"]].map(([k, n]) => (
                    <button key={k} aria-pressed={autoMode === k} onClick={() => { setSetting("auto_mode", k); toast("Automatic signals", n); }}>{n}</button>
                  ))}
                </div>
              </div>
              <div className="panel">
                <div className="sec">
                  <h3>Waiting for your approval</h3>
                  {pending.length ? (
                    pending.map((s) => (
                      <div key={s.id} style={{ display: "flex", flexWrap: "wrap", gap: 12, alignItems: "center", padding: "10px 0", borderBottom: "1px solid #1A1E2A" }}>
                        <b>{s.sym}</b>
                        <SideP side={s.side} />
                        <span className="mono" style={{ fontSize: 13 }}>E {fmt(s.entry)} · SL {fmt(s.stop)} · TP2 {fmt(s.tp2)}</span>
                        <span className="mut" style={{ fontSize: 13, flex: "1 1 200px" }}>{s.modeName} · {s.scoreText} · {ago(s.openedAt)} · now {s.status}</span>
                        <button className="btn sm gold" onClick={async () => { await c!.from("signals").update({ approved: true }).eq("id", s.dbId); await announce(s); toast(`Sent ${s.sym}`, "Members were notified."); reload(); }}>Approve and send</button>
                        <button className="btn sm danger" onClick={async () => { await c!.from("signals").update({ status: "cancelled" }).eq("id", s.dbId); toast(`Rejected ${s.sym}`, "Members were not notified."); reload(); }}>Reject</button>
                      </div>
                    ))
                  ) : (
                    <p className="mut" style={{ margin: 0 }}>Nothing waiting.</p>
                  )}
                </div>
              </div>
              <form
                className="panel pad"
                style={{ display: "flex", flexDirection: "column", gap: 12 }}
                onSubmit={async (e) => {
                  e.preventDefault();
                  const f = new FormData(e.currentTarget);
                  const g = (k: string) => String(f.get(k) ?? "").trim();
                  const entry = parseFloat(g("entry"));
                  const stop = parseFloat(g("stop"));
                  if (!(entry > 0 && stop > 0) || entry === stop) return toast("Check entry and stop");
                  const side = g("side") === "Short" ? -1 : 1;
                  if ((side === -1 && stop < entry) || (side === 1 && stop > entry)) return toast("Stop is on the wrong side", side === -1 ? "For a short the stop is above entry." : "For a long the stop is below entry.");
                  const r = Math.abs(entry - stop);
                  const tp1 = parseFloat(g("tp1")) || entry + side * r;
                  const tp2 = parseFloat(g("tp2")) || entry + side * 2 * r;
                  const { data, error } = await c!
                    .from("signals")
                    .insert({ symbol: g("sym"), mode: "manual", side, kind: "manual", entry, stop, tp1, tp2, split: true, status: "open", source: "manual", approved: true, note: g("note") || null })
                    .select("*")
                    .single();
                  if (error) return toast("Could not publish", error.message);
                  await announce(rowToSignal(data));
                  toast("Signal published", `${g("sym")} ${g("side").toLowerCase()}`);
                  e.currentTarget.reset();
                  reload();
                }}
              >
                <h3 style={{ fontSize: 24 }}>Post a manual signal</h3>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(140px,1fr))", gap: 10 }}>
                  <label className="l">Coin
                    <select className="f" name="sym" onChange={(e) => { const p = prices[e.target.value]; const fm = e.target.form!; if (p) { (fm.elements.namedItem("entry") as HTMLInputElement).value = plain(p); (fm.elements.namedItem("stop") as HTMLInputElement).value = plain(p * 1.012); } }}>
                      {COINS.map((x) => <option key={x.sym}>{x.sym}</option>)}
                    </select>
                  </label>
                  <label className="l">Side<select className="f" name="side"><option>Short</option><option>Long</option></select></label>
                  <label className="l">Entry<input className="f mono" name="entry" inputMode="decimal" required /></label>
                  <label className="l">Stop<input className="f mono" name="stop" inputMode="decimal" required /></label>
                  <label className="l">Target 1<input className="f mono" name="tp1" inputMode="decimal" placeholder="auto 1R" /></label>
                  <label className="l">Target 2<input className="f mono" name="tp2" inputMode="decimal" placeholder="auto 2R" /></label>
                </div>
                <label className="l">Note to members<input className="f" name="note" placeholder="Why you like this trade" /></label>
                <p className="mut" style={{ margin: 0, fontSize: 13 }}>Posts in #signals and notifies every member. Manual signals are not tracked automatically: update them from the table below.</p>
                <button className="btn gold" style={{ alignSelf: "flex-start" }}>Publish signal</button>
              </form>
              <div className="panel scroll">
                <table className="t" style={{ minWidth: 760 }}>
                  <thead><tr><th>Pair</th><th>Side</th><th>Mode</th><th>Opened</th><th className="n">Entry</th><th>Status</th><th className="n">Result</th><th></th></tr></thead>
                  <tbody>
                    {live.slice(0, 60).map((s) => (
                      <tr key={s.id}>
                        <td><b>{s.sym}</b></td>
                        <td><SideP side={s.side} /></td>
                        <td className="mut">{s.modeName}</td>
                        <td className="mut">{tStr(s.openedAt)}</td>
                        <td className="n">{fmt(s.entry)}</td>
                        <td>{s.status}</td>
                        <td className="n">{s.resultR === null ? "Open" : signedR(s.resultR)}</td>
                        <td>
                          {s.source === "manual" && s.resultR === null && (
                            <select className="f" style={{ width: "auto", minHeight: 32, fontSize: 13 }} defaultValue="" onChange={async (e) => {
                              const v = e.target.value;
                              const res: Record<string, number> = { stop: -1, breakeven: 0.5, tp2: 1.5, tp1: NaN };
                              await c!.from("signals").update({ status: v, result_r: Number.isNaN(res[v]) ? null : res[v], closed_at: v === "tp1" ? null : new Date().toISOString() }).eq("id", s.dbId);
                              await c!.from("messages").insert({ channel: "signals", user_id: profile!.id, author: profile!.name, role: "Owner", body: `${s.sym}: ${e.target.selectedOptions[0].text}`, signal_id: s.dbId });
                              reload();
                            }}>
                              <option value="" disabled>Update…</option>
                              <option value="tp1">Target 1 hit</option>
                              <option value="tp2">Target 2 hit</option>
                              <option value="breakeven">Closed at entry after TP1</option>
                              <option value="stop">Stopped out</option>
                            </select>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {tab === "strategies" && (
            <div className="apane on">
              <h2>Strategies</h2>
              <div className="panel list">
                {SIGNAL_MODES.map((id) => {
                  const m = modeById(id);
                  const on = strat[id] !== false;
                  return (
                    <div key={id}>
                      <div className="grow">
                        <b>Daily Break · {m.name} · {sidesNow === "both" ? "shorts + longs" : sidesNow === "long" ? "longs" : "shorts"}</b>
                        <small>{m.htfName} swing-low break → {m.htfName} FVG / order block → {m.ltfName} rejection → retest entry. Score 4+ and 24h delta on your side.</small>
                        <small>{m.tested}</small>
                      </div>
                      <Sw on={on} label={`${m.name} on`} onClick={() => setSetting("strategies", { ...strat, [id]: !on })} />
                    </div>
                  );
                })}
              </div>
              <h2 style={{ marginTop: 22 }}>Signal settings</h2>
              <p className="mut" style={{ fontSize: 14 }}>
                The same inputs as your TradingView script. The scanner uses these for the signals members get. Exit now: {EXIT_LABEL[sigOpts.exit]}. Trades run until stop or target (the drawing length no
                longer closes them). The scanner checks 12 coins (change them with SCAN_COINS in Vercel) every time the cron service calls it.
              </p>
              <div className="panel" style={{ padding: 16, maxWidth: 560 }}>
                <StrategyForm value={sigOpts} onChange={(v) => setSetting("signal_opts", cleanSettings(v))} />
              </div>
            </div>
          )}

          {tab === "access" && (
            <div className="apane on">
              <h2>Indicators &amp; modes</h2>
              <p className="mut" style={{ fontSize: 14, margin: 0 }}>
                Choose what shows on the chart. <b>Me</b> = in your own list. <b>Members</b> = members can add it. Write your own indicators in the Pine Editor on the Live chart page.
              </p>
              <div className="panel list">
                <div style={{ fontSize: 12, color: "var(--mut)", textTransform: "uppercase", letterSpacing: ".08em" }}>
                  <div className="grow">Daily Break modes (timeframes)</div>
                  <span style={{ width: 66, textAlign: "center" }}>Me</span>
                  <span style={{ width: 66, textAlign: "center" }}>Members</span>
                </div>
                {MODES.map((m) => {
                  const a = lib.modeOf(m.id);
                  return (
                    <div key={m.id}>
                      <div className="grow"><b>{m.name}</b><small>{m.htfName} zones, {m.ltfName} entries · {m.tested}</small></div>
                      <span style={{ width: 66, textAlign: "center" }}><Sw on={a.owner} label={`${m.name} for me`} onClick={() => lib.setModeFor(m.id, "owner", !a.owner)} /></span>
                      <span style={{ width: 66, textAlign: "center" }}><Sw on={a.members} label={`${m.name} for members`} onClick={() => lib.setModeFor(m.id, "members", !a.members)} /></span>
                    </div>
                  );
                })}
              </div>
              <p className="mock" style={{ margin: 0 }}>This only changes what people see on the chart. Which modes the scanner sends as signals is set in the Strategies tab.</p>
              <div className="panel list">
                <div style={{ fontSize: 12, color: "var(--mut)", textTransform: "uppercase", letterSpacing: ".08em" }}>
                  <div className="grow">Indicators</div>
                  <span style={{ width: 66, textAlign: "center" }}>Me</span>
                  <span style={{ width: 66, textAlign: "center" }}>Members</span>
                </div>
                {lib.catalog.map((c) => {
                  const a = lib.accessOf(c.key);
                  const set = async (who: "owner" | "members", on: boolean) => {
                    const err = await lib.setAccessFor(c.key, who, on);
                    if (err) toast("Could not save", err);
                  };
                  return (
                    <div key={c.key}>
                      <div className="grow">
                        <b>{c.name}</b> {c.kind === "script" && <span className="pill gold">your script</span>}
                        <small>{c.about}</small>
                      </div>
                      <span style={{ width: 66, textAlign: "center" }}><Sw on={a.owner} label={`${c.name} for me`} onClick={() => set("owner", !a.owner)} /></span>
                      <span style={{ width: 66, textAlign: "center" }}><Sw on={a.members} label={`${c.name} for members`} onClick={() => set("members", !a.members)} /></span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {tab === "notify" && (
            <div className="apane on">
              <h2>Notifications</h2>
              <div className="panel list">
                <div><div className="grow"><b>In-app bell</b><small>Every member sees new signals, target hits and your announcements live.</small></div><span className="pill gold">On</span></div>
                <div><div className="grow"><b>Phone and desktop notifications</b><small>Members allow them in their browser. Shown while the site is open in a tab.</small></div><span className="pill gold">On</span></div>
                <div><div className="grow"><b>Telegram channel</b><small>Add TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID in Vercel to post every signal to your Telegram channel (free).</small></div><span className="pill">Optional</span></div>
                <div><div className="grow"><b>Email</b><small>Comes later with a mail service.</small></div><span className="pill">Later</span></div>
              </div>
              <form
                className="panel pad"
                style={{ display: "flex", flexDirection: "column", gap: 12 }}
                onSubmit={async (e) => {
                  e.preventDefault();
                  const f = new FormData(e.currentTarget);
                  const t = String(f.get("t")), m = String(f.get("m"));
                  await c!.from("notifications").insert({ title: t, body: m, audience: "All members" });
                  await c!.from("messages").insert({ channel: "announcements", user_id: profile!.id, author: profile!.name, role: "Owner", body: `${t}. ${m}` });
                  toast("Announcement sent", t);
                  e.currentTarget.reset();
                  reload();
                }}
              >
                <h3 style={{ fontSize: 24 }}>Send an announcement</h3>
                <label className="l">Title<input className="f" name="t" required /></label>
                <label className="l">Message<textarea className="f" name="m" required /></label>
                <button className="btn gold" style={{ alignSelf: "flex-start" }}>Send to all members</button>
              </form>
              <div className="panel scroll">
                <table className="t">
                  <thead><tr><th>Sent</th><th>Title</th><th>To</th></tr></thead>
                  <tbody>
                    {notes.filter((n) => !n.user_id).map((n) => (
                      <tr key={n.id}><td className="mut">{ago(Date.parse(n.created_at))}</td><td>{n.title}</td><td className="mut">{n.audience}</td></tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {tab === "community" && (
            <div className="apane on">
              <h2>Community</h2>
              <div className="panel list">
                {chans.map((ch) => (
                  <div key={ch.id}>
                    <div className="grow"><b># {ch.name}</b><small>{ch.description}</small></div>
                    <span className="mut" style={{ fontSize: 13 }}>Read only</span>
                    <Sw on={ch.read_only} label={`Read only #${ch.name}`} onClick={async () => { await c!.from("channels").update({ read_only: !ch.read_only }).eq("id", ch.id); reload(); }} />
                    <button className="btn sm danger" onClick={async () => { if (!confirm(`Delete #${ch.name} and its messages?`)) return; await c!.from("channels").delete().eq("id", ch.id); reload(); }}>Delete</button>
                  </div>
                ))}
              </div>
              <form
                className="panel pad"
                style={{ display: "flex", flexWrap: "wrap", gap: 10, alignItems: "end" }}
                onSubmit={async (e) => {
                  e.preventDefault();
                  const f = new FormData(e.currentTarget);
                  const n = String(f.get("n")).toLowerCase();
                  const { error } = await c!.from("channels").insert({ id: n, name: n, description: String(f.get("d") || "New channel") });
                  toast(error ? "Could not create" : "Channel created", error ? error.message : `#${n}`);
                  e.currentTarget.reset();
                  reload();
                }}
              >
                <label className="l" style={{ flex: "1 1 200px" }}>New channel name<input className="f" name="n" required pattern="[A-Za-z0-9-]{2,24}" title="Letters, numbers and dashes" /></label>
                <label className="l" style={{ flex: "2 1 260px" }}>Description<input className="f" name="d" /></label>
                <button className="btn gold">Create channel</button>
              </form>
              <div className="panel list">
                <div>
                  <div className="grow"><b>Slow mode</b><small>Members can post once every 30 seconds</small></div>
                  <Sw on={!!settings.slow_mode} label="Slow mode" onClick={() => setSetting("slow_mode", !settings.slow_mode)} />
                </div>
                {muted.map((id) => (
                  <div key={id}>
                    <div className="grow"><b>{members.find((m) => m.id === id)?.name ?? id}</b><small>Muted</small></div>
                    <button className="btn sm" onClick={() => setSetting("muted", muted.filter((x) => x !== id))}>Unmute</button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
