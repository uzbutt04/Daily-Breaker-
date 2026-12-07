"use client";
import { useState } from "react";
import { COINS } from "@/lib/coins";
import { plain } from "@/lib/format";
import { useApp } from "../AppProvider";
import { alertText, useAlerts, type Alert } from "./useAlerts";

export default function AlertModal({ sym, price, onClose, testMode }: { sym: string; price: number | null; onClose: () => void; testMode: boolean }) {
  const { toast, prices, session } = useApp();
  const { add } = useAlerts();
  const [symbol, setSymbol] = useState(sym);
  const [type, setType] = useState<Alert["type"]>("above");
  const [val, setVal] = useState(price ? plain(price) : "");
  const [push, setPush] = useState(true);
  const syms = COINS.some((c) => c.sym === sym) ? COINS.map((c) => c.sym) : [sym, ...COINS.map((c) => c.sym)];
  const needsValue = type === "above" || type === "below";

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const v = parseFloat(val);
    if (needsValue && !(v > 0)) return toast("Enter a price");
    if (!needsValue && !session && !testMode) return toast("Sign in first", "Signal alerts are checked on the server for members.");
    if (push && typeof Notification !== "undefined" && Notification.permission === "default") await Notification.requestPermission();
    const a = { symbol, type, value: needsValue ? v : null, channels: push ? "In-app, Push" : "In-app", last_price: prices[symbol] ?? price } as Omit<Alert, "id" | "triggered_at">;
    await add(a);
    toast("Alert created", `${symbol} · ${alertText({ ...a, id: 0, triggered_at: null })}`);
    onClose();
  }

  return (
    <div className="modal" role="dialog" aria-modal="true" aria-labelledby="alH" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="mbox">
        <div className="mhead">
          <h2 id="alH">New alert</h2>
          <button className="ibtn" aria-label="Close" onClick={onClose}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M6 6l12 12M18 6L6 18" /></svg>
          </button>
        </div>
        <form className="mbody" onSubmit={submit} style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <label className="l">
            Coin
            <select className="f" value={symbol} onChange={(e) => setSymbol(e.target.value)}>
              {syms.map((s) => <option key={s}>{s}</option>)}
            </select>
          </label>
          <label className="l">
            When
            <select className="f" value={type} onChange={(e) => setType(e.target.value as Alert["type"])}>
              <option value="above">Price crosses above</option>
              <option value="below">Price crosses below</option>
              <option value="signal">A new Daily Break signal on this coin</option>
              <option value="setup">A setup is forming (waiting for retest)</option>
            </select>
          </label>
          {needsValue && (
            <label className="l">
              Price
              <input className="f mono" inputMode="decimal" value={val} onChange={(e) => setVal(e.target.value)} />
            </label>
          )}
          <div>
            <div className="mut" style={{ fontSize: 13, marginBottom: 4 }}>Send to</div>
            <label className="chk"><input type="checkbox" checked disabled /> In the app (bell)</label>
            <label className="chk"><input type="checkbox" checked={push} onChange={(e) => setPush(e.target.checked)} /> Phone / desktop notification</label>
            <p className="mut" style={{ fontSize: 12.5, margin: "4px 6px" }}>
              {session ? "Saved to your account and checked every few minutes, even when this page is closed." : "Kept in this browser and checked while the page is open. Sign in to have them checked all the time."} Telegram and email come later.
            </p>
          </div>
          <button className="btn gold">Create alert</button>
        </form>
      </div>
    </div>
  );
}
