"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useApp } from "./AppProvider";
import { COINS } from "@/lib/coins";
import { fmt, signedPct, ago } from "@/lib/format";

export function Tape() {
  const { prices, open24 } = useApp();
  const items = COINS.slice(0, 20).filter((c) => prices[c.sym]);
  if (!items.length) return <div className="tape" aria-label="Live prices"><div className="run"><span className="mut">Loading live prices…</span></div></div>;
  const row = (pre: string) => items.map((c) => {
    const p = prices[c.sym];
    const o = open24[c.sym];
    const ch = o ? (p / o - 1) * 100 : 0;
    return (
      <span key={pre + c.sym} aria-hidden={pre === "b" ? true : undefined}>
        <b>{c.base}</b>
        <span className="mono">{fmt(p)}</span> <span className={`mono ${ch >= 0 ? "up" : "dn"}`}>{signedPct(ch)}</span>
      </span>
    );
  });
  return (
    <div className="tape" aria-label="Live prices">
      <div className="run">
        {row("a")}
        {row("b")}
      </div>
    </div>
  );
}

const NAV = [
  ["/", "Home"],
  ["/chart", "Live chart"],
  ["/signals", "Signals"],
  ["/community", "Community"],
  ["/pricing", "Pricing"],
] as const;

export function Header() {
  const path = usePathname();
  const { session, profile, isOwner, testMode, notes, unread, markRead, signOut, accountProblem } = useApp();
  const [clock, setClock] = useState("");
  const [open, setOpen] = useState(false);
  const [menu, setMenu] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const t = () => setClock(new Date().toLocaleTimeString("en-AU", { hour: "2-digit", minute: "2-digit", second: "2-digit" }));
    t();
    const i = setInterval(t, 1000);
    return () => clearInterval(i);
  }, []);
  useEffect(() => {
    const h = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false);
        setMenu(false);
      }
    };
    document.addEventListener("click", h);
    return () => document.removeEventListener("click", h);
  }, []);

  return (
    <header className="top">
      <Link className="brand" href="/" aria-label="Daily Breaker home">
        <svg width="34" height="34" viewBox="0 0 34 34" aria-hidden="true">
          <defs>
            <linearGradient id="lg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#FBE7B0" /><stop offset=".5" stopColor="#E7C26B" /><stop offset="1" stopColor="#B8893A" /></linearGradient>
          </defs>
          <rect x="1.5" y="1.5" width="31" height="31" rx="9" fill="#0B0D14" stroke="url(#lg)" />
          <path d="M8 11l7 7 4-4 7 9" fill="none" stroke="url(#lg)" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        <b>Daily Breaker</b>
        <i>Signals</i>
      </Link>
      <nav className="main" aria-label="Main">
        {NAV.map(([href, label]) => (
          <Link key={href} href={href} aria-current={path === href ? "page" : undefined}>
            {label}
          </Link>
        ))}
        {isOwner && (
          <Link href="/console" className="own" aria-current={path === "/console" ? "page" : undefined}>
            Owner console
          </Link>
        )}
      </nav>
      <div className="hdr-r" ref={ref}>
        <span className="mono mut" style={{ fontSize: 13 }} suppressHydrationWarning>
          {clock}
        </span>
        {session && (
          <button
            className="ibtn"
            aria-label="Notifications"
            aria-expanded={open}
            onClick={(e) => {
              e.stopPropagation();
              setOpen(!open);
              setMenu(false);
              markRead();
            }}
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round">
              <path d="M6 16V11a6 6 0 0112 0v5l1.5 2h-15z" />
              <path d="M10 20a2 2 0 004 0" />
            </svg>
            {unread > 0 && <span className="badge">{unread}</span>}
          </button>
        )}
        {session ? (
          <button className="acct" title={profile?.email ?? ""} aria-label="Your account" aria-expanded={menu} onClick={(e) => { e.stopPropagation(); setMenu(!menu); setOpen(false); }}>
            <span className="avatar">{(profile?.name ?? session.user.email ?? "U").slice(0, 1).toUpperCase()}</span>
            <span className="acct-n">{(profile?.name ?? session.user.email?.split("@")[0] ?? "Account").split(" ")[0]}</span>
          </button>
        ) : (
          <>
            {testMode && <span className="pill gold" title="Accounts turn on once Supabase is connected">Test mode</span>}
            <Link className="btn sm ghost" href="/login">
              Sign in
            </Link>
            {path !== "/" && (
              <Link className="btn sm gold" href="/">
                Free trial
              </Link>
            )}
          </>
        )}
        {open && (
          <div className="pop" id="bell">
            <div className="mut" style={{ fontSize: 12, padding: "4px 6px 8px" }}>
              Notifications
            </div>
            {notes.length ? (
              notes.map((n) => (
                <div className="nitem" key={n.id}>
                  {n.title}
                  <small>{ago(n.at)}</small>
                </div>
              ))
            ) : (
              <p className="mut" style={{ fontSize: 13, margin: 6 }}>Nothing yet. New signals and your alerts show up here.</p>
            )}
            {typeof Notification !== "undefined" && Notification.permission === "default" && (
              <button className="btn sm" style={{ margin: 6 }} onClick={() => Notification.requestPermission()}>
                Also show them as phone/desktop notifications
              </button>
            )}
          </div>
        )}
        {menu && session && (
          <div className="pop" style={{ right: 0, top: 52, width: 260 }}>
            <div style={{ padding: 6 }}>
              <b>{profile?.name ?? session.user.email?.split("@")[0] ?? "Member"}</b>
              <div className="mut" style={{ fontSize: 13 }}>{profile?.email ?? session.user.email}</div>
              <div style={{ marginTop: 8 }}>
                <span className="pill gold">{!profile ? (accountProblem ? "Account problem" : "Loading account…") : profile.role === "owner" ? "Owner" : `${profile.plan} · ${profile.status}`}</span>
              </div>
              {!profile && accountProblem && (
                <p className="notice dn" style={{ fontSize: 12, margin: "8px 0 0" }}>{accountProblem}</p>
              )}
              {profile && profile.status === "Trial" && profile.role !== "owner" && (
                <p className="mut" style={{ fontSize: 13, margin: "8px 0 0" }}>
                  Trial {Date.parse(profile.trial_ends_at) > Date.now() ? `ends ${new Date(profile.trial_ends_at).toLocaleString("en-AU", { weekday: "short", hour: "2-digit", minute: "2-digit" })}` : "has ended"}
                </p>
              )}
            </div>
            <button className="btn sm ghost" style={{ width: "100%", marginTop: 6 }} onClick={(e) => { e.stopPropagation(); setMenu(false); signOut(); }}>
              Sign out
            </button>
          </div>
        )}
      </div>
    </header>
  );
}
