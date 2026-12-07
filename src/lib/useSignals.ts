"use client";
import { useCallback, useEffect, useState } from "react";
import { sb, supabaseReady } from "./supabase/browser";
import { rowToSignal, type Setup, type Signal } from "./signal";
import { modeById } from "./engine/modes";
import type { ModeId } from "./engine/types";

export interface SignalsState {
  signals: Signal[];
  setups: Setup[];
  loading: boolean;
  error: string | null;
  /** "live" = worked out from candles now (test mode); "db" = saved forward-only log */
  from: "live" | "db";
  reload: () => void;
}

export function useSignals(enabled = true): SignalsState {
  const [signals, setSignals] = useState<Signal[]>([]);
  const [setups, setSetups] = useState<Setup[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [n, setN] = useState(0);
  const reload = useCallback(() => setN((x) => x + 1), []);

  useEffect(() => {
    if (!enabled) return;
    let dead = false;
    (async () => {
      setLoading(true);
      try {
        const c = sb();
        if (c) {
          const [{ data: rows, error: e1 }, { data: srows }] = await Promise.all([
            c.from("signals").select("*").order("opened_at", { ascending: false }).limit(200),
            c.from("setups").select("*").order("seen_at", { ascending: false }).limit(50),
          ]);
          if (e1) throw new Error(e1.message);
          if (dead) return;
          setSignals((rows ?? []).filter((r) => r.approved).map(rowToSignal));
          setSetups(
            (srows ?? []).map((r) => ({
              key: r.key, sym: r.symbol, mode: r.mode, modeName: modeById(r.mode as ModeId).name, side: r.side, level: r.level, stop: r.stop,
              tp1: r.tp1, tp2: r.tp2, score: r.score, scoreText: r.score_text, seenAt: Date.parse(r.seen_at), until: Date.parse(r.until_at),
            })),
          );
        } else {
          const r = await fetch("/api/signals");
          const j = await r.json();
          if (dead) return;
          if (j.error) setError(j.error);
          setSignals(j.signals ?? []);
          setSetups(j.setups ?? []);
        }
        setError(null);
      } catch (e) {
        if (!dead) setError(e instanceof Error ? e.message : String(e));
      } finally {
        if (!dead) setLoading(false);
      }
    })();
    return () => {
      dead = true;
    };
  }, [enabled, n]);

  // live updates when the database changes
  useEffect(() => {
    const c = sb();
    if (!c || !enabled) return;
    const ch = c.channel("signals-live").on("postgres_changes", { event: "*", schema: "public", table: "signals" }, () => reload()).subscribe();
    return () => {
      c.removeChannel(ch);
    };
  }, [enabled, reload]);

  return { signals, setups, loading, error, from: supabaseReady ? "db" : "live", reload };
}
