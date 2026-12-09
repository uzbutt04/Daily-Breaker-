"use client";
// Member's alerts: saved in the database when signed in (checked by the server scanner every few minutes),
// otherwise kept in this browser and checked while the page is open.
import { useCallback, useEffect, useRef, useState } from "react";
import { sb } from "@/lib/supabase/browser";
import { useApp } from "../AppProvider";
import { fmt } from "@/lib/format";

export interface Alert {
  id: string | number;
  symbol: string;
  type: "above" | "below" | "signal" | "setup";
  value: number | null;
  channels: string;
  triggered_at: string | null;
  last_price?: number | null;
}

export const alertText = (a: Alert) =>
  a.type === "above" ? `Crosses above ${fmt(a.value)}` : a.type === "below" ? `Crosses below ${fmt(a.value)}` : a.type === "signal" ? "New Daily Break signal" : "Setup forming";

const LKEY = "db.alerts";

export function useAlerts() {
  const { session, prices, toast } = useApp();
  const [alerts, setAlerts] = useState<Alert[]>([]);
  const db = session ? sb() : null;
  const prev = useRef<Record<string, number>>({});

  const reload = useCallback(async () => {
    if (db) {
      const { data } = await db.from("alerts").select("*").order("created_at", { ascending: false });
      setAlerts((data as Alert[]) ?? []);
    } else {
      try {
        setAlerts(JSON.parse(localStorage.getItem(LKEY) ?? "[]"));
      } catch {
        setAlerts([]);
      }
    }
  }, [db]);
  useEffect(() => {
    reload();
    const h = () => reload();
    window.addEventListener("db-alerts", h);
    return () => window.removeEventListener("db-alerts", h);
  }, [reload]);

  const saveLocal = (list: Alert[]) => {
    localStorage.setItem(LKEY, JSON.stringify(list));
    setAlerts(list);
  };

  const add = async (a: Omit<Alert, "id" | "triggered_at">) => {
    if (db) {
      const { error } = await db.from("alerts").insert({ symbol: a.symbol, type: a.type, value: a.value, channels: a.channels, last_price: a.last_price ?? null });
      if (error) return toast("Could not save the alert", error.message);
    } else saveLocal([{ ...a, id: Date.now(), triggered_at: null }, ...alerts]);
    window.dispatchEvent(new Event("db-alerts"));
  };

  const remove = async (id: Alert["id"]) => {
    if (db) await db.from("alerts").delete().eq("id", id);
    else saveLocal(alerts.filter((a) => a.id !== id));
    window.dispatchEvent(new Event("db-alerts"));
  };

  // local alerts: check while the page is open
  useEffect(() => {
    if (db) return;
    let changed = false;
    const next = alerts.map((a) => {
      if (a.triggered_at || (a.type !== "above" && a.type !== "below") || a.value === null) return a;
      const p0 = prev.current[a.symbol];
      const p1 = prices[a.symbol];
      if (p0 === undefined || p1 === undefined) return a;
      if ((a.type === "above" && p0 < a.value && p1 >= a.value) || (a.type === "below" && p0 > a.value && p1 <= a.value)) {
        changed = true;
        toast(`Alert: ${a.symbol} ${alertText(a).toLowerCase()}`, `Price now ${fmt(p1)}`);
        if (typeof Notification !== "undefined" && Notification.permission === "granted") new Notification(`${a.symbol} ${alertText(a).toLowerCase()}`);
        return { ...a, triggered_at: new Date().toISOString() };
      }
      return a;
    });
    prev.current = { ...prices };
    if (changed) saveLocal(next);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prices]);

  /** move a price alert to a new level (dragging its line on the chart) */
  const update = async (id: Alert["id"], value: number, price: number | null) => {
    const type: Alert["type"] = price !== null && value < price ? "below" : "above";
    if (db) {
      const { error } = await db.from("alerts").update({ value, type, last_price: price, triggered_at: null }).eq("id", id);
      if (error) return toast("Could not move the alert", error.message);
    } else saveLocal(alerts.map((a) => (a.id === id ? { ...a, value, type, last_price: price, triggered_at: null } : a)));
    window.dispatchEvent(new Event("db-alerts"));
  };

  return { alerts, add, remove, update, inDb: !!db };
}
