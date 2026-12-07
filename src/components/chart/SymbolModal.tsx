"use client";
import { useEffect, useMemo, useState } from "react";
import { COINS, coinBySym, hue } from "@/lib/coins";
import { fetchAllSymbols } from "@/lib/market";
import { fmt, signedPct } from "@/lib/format";
import { useApp } from "../AppProvider";

export default function SymbolModal({ onClose, onPick }: { onClose: () => void; onPick: (s: string) => void }) {
  const { prices, open24 } = useApp();
  const [q, setQ] = useState("");
  const [tab, setTab] = useState<"all" | "fav" | "top" | "meme">("all");
  const [fav, setFav] = useState<string[]>([]);
  const [all, setAll] = useState<string[]>([]);

  useEffect(() => {
    try {
      setFav(JSON.parse(localStorage.getItem("db.fav") ?? '["BTCUSDT","ETHUSDT","SOLUSDT","XRPUSDT"]'));
    } catch {
      /* none */
    }
    fetchAllSymbols().then(setAll).catch(() => {});
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", k);
    return () => document.removeEventListener("keydown", k);
  }, [onClose]);

  const list = useMemo(() => {
    const known = new Set(COINS.map((c) => c.sym));
    const syms = [...COINS.map((c) => c.sym), ...all.filter((s) => !known.has(s))];
    const qq = q.trim().toLowerCase();
    return syms
      .filter((s) => {
        const c = coinBySym(s);
        if (tab === "fav" && !fav.includes(s)) return false;
        if ((tab === "top" || tab === "meme") && !c.tags.includes(tab)) return false;
        return !qq || s.toLowerCase().includes(qq) || c.name.toLowerCase().includes(qq);
      })
      .slice(0, 120);
  }, [q, tab, fav, all]);

  const toggleFav = (s: string) => {
    const n = fav.includes(s) ? fav.filter((x) => x !== s) : [...fav, s];
    setFav(n);
    localStorage.setItem("db.fav", JSON.stringify(n));
  };

  return (
    <div className="modal" role="dialog" aria-modal="true" aria-labelledby="symH" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="mbox">
        <div className="mhead">
          <h2 id="symH">Find a coin</h2>
          <button className="ibtn" aria-label="Close" onClick={onClose}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M6 6l12 12M18 6L6 18" /></svg>
          </button>
        </div>
        <div className="mbody">
          <input className="f" autoFocus placeholder="Search BTC, Solana, PEPE…" aria-label="Search coins" value={q} onChange={(e) => setQ(e.target.value)} />
          <div className="tabs" style={{ margin: "10px 0" }}>
            {(["all", "fav", "top", "meme"] as const).map((t) => (
              <button key={t} aria-pressed={tab === t} onClick={() => setTab(t)}>
                {t === "all" ? `All${all.length ? ` (${all.length})` : ""}` : t === "fav" ? "Favourites" : t === "top" ? "Top 10" : "Meme"}
              </button>
            ))}
          </div>
          <div className="coins">
            {list.length ? (
              list.map((s) => {
                const c = coinBySym(s);
                const p = prices[s];
                const ch = p && open24[s] ? (p / open24[s] - 1) * 100 : null;
                return (
                  <div key={s} style={{ display: "flex", alignItems: "center", gap: 4 }}>
                    <button onClick={() => onPick(s)}>
                      <span className="cicon" style={{ background: `hsl(${hue(c.base)} 45% 65%)` }}>{c.base.slice(0, 3)}</span>
                      <span>
                        <b>{s}</b> <span className="mut" style={{ fontSize: 13 }}>{c.name !== c.base ? c.name : ""}</span>
                      </span>
                      <span className="mono" style={{ fontSize: 13 }}>{fmt(p)}</span>
                      <span className={`mono ${ch !== null && ch >= 0 ? "up" : "dn"}`} style={{ fontSize: 12, textAlign: "right" }}>{ch !== null ? signedPct(ch) : ""}</span>
                    </button>
                    <button className="star" aria-pressed={fav.includes(s)} aria-label={`Favourite ${s}`} onClick={() => toggleFav(s)}>★</button>
                  </div>
                );
              })
            ) : (
              <p className="mut">No coins match.</p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
