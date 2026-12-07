"use client";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { sb, supabaseReady } from "@/lib/supabase/browser";
import { fetchTickers, streamTickers } from "@/lib/market";

export interface Profile {
  id: string;
  name: string;
  email: string;
  role: "owner" | "member";
  plan: "Free" | "Pro" | "Elite";
  status: "Trial" | "Active" | "Suspended";
  trial_ends_at: string;
  country: string | null;
  created_at: string;
}

export interface Note {
  id: string | number;
  title: string;
  body?: string | null;
  at: number;
}

interface Toast {
  id: number;
  title: string;
  body?: string;
}

interface AppState {
  ready: boolean;
  session: Session | null;
  profile: Profile | null;
  /** can see live signals and the Daily Break drawings */
  access: boolean;
  isOwner: boolean;
  /** true in test mode (Supabase not connected yet): everything is open */
  testMode: boolean;
  prices: Record<string, number>;
  open24: Record<string, number>;
  toast: (title: string, body?: string) => void;
  notes: Note[];
  unread: number;
  markRead: () => void;
  refreshProfile: () => Promise<void>;
  /** plain-words reason the account couldn't be loaded, if any */
  accountProblem: string | null;
  signOut: () => Promise<void>;
}

const Ctx = createContext<AppState | null>(null);

export const useApp = () => {
  const v = useContext(Ctx);
  if (!v) throw new Error("useApp outside provider");
  return v;
};

export function hasAccess(p: Profile | null) {
  if (!p) return false;
  if (p.role === "owner") return true;
  if (p.status === "Suspended") return false;
  if (p.status === "Active") return p.plan !== "Free";
  return Date.parse(p.trial_ends_at) > Date.now();
}

export default function AppProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(!supabaseReady);
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [accountProblem, setAccountProblem] = useState<string | null>(null);
  const [prices, setPrices] = useState<Record<string, number>>({});
  const [open24, setOpen24] = useState<Record<string, number>>({});
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [notes, setNotes] = useState<Note[]>([]);
  const [unread, setUnread] = useState(0);
  const tid = useRef(0);

  const toast = useCallback((title: string, body?: string) => {
    const id = ++tid.current;
    setToasts((t) => [...t, { id, title, body }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 5200);
  }, []);

  // live prices for the tape and watchlist
  useEffect(() => {
    let stop = () => {};
    let pending: Record<string, number> = {};
    let timer: ReturnType<typeof setInterval> | null = null;
    fetchTickers()
      .then((t) => {
        const p: Record<string, number> = {};
        const o: Record<string, number> = {};
        for (const k in t) {
          p[k] = t[k].price;
          o[k] = t[k].open24;
        }
        setPrices(p);
        setOpen24(o);
      })
      .catch(() => {});
    stop = streamTickers((u) => {
      pending = { ...pending, ...u };
    });
    timer = setInterval(() => {
      if (Object.keys(pending).length) {
        const u = pending;
        pending = {};
        setPrices((p) => ({ ...p, ...u }));
      }
    }, 1000);
    return () => {
      stop();
      if (timer) clearInterval(timer);
    };
  }, []);

  const loadProfile = useCallback(async (s: Session | null) => {
    const c = sb();
    if (!c || !s) {
      setProfile(null);
      return;
    }
    // the server route also creates a missing profile and fixes a missing owner
    let problem: string | null = null;
    try {
      const r = await fetch("/api/me", { method: "POST", headers: { authorization: `Bearer ${s.access_token}` }, cache: "no-store" });
      const j = await r.json().catch(() => ({}));
      if (j.profile) {
        setProfile(j.profile as Profile);
        setAccountProblem(null);
        return;
      }
      problem = j.problem ?? `Account check failed (HTTP ${r.status}).`;
    } catch (e) {
      problem = `Account check could not reach the server: ${String(e)}`;
    }
    const { data, error } = await c.from("profiles").select("*").eq("id", s.user.id).maybeSingle();
    setProfile((data as Profile) ?? null);
    setAccountProblem(data ? null : problem + (error ? ` / ${error.message}` : ""));
    if (!data) console.warn("[Daily Breaker] account problem:", problem, error);
  }, []);

  // re-read the role/plan when the tab comes back into view, and every 2 minutes
  const sessionRef = useRef<Session | null>(null);
  sessionRef.current = session;
  useEffect(() => {
    if (!supabaseReady) return;
    const again = () => {
      if (document.visibilityState === "visible" && sessionRef.current) loadProfile(sessionRef.current);
    };
    document.addEventListener("visibilitychange", again);
    window.addEventListener("focus", again);
    const t = setInterval(again, 120_000);
    return () => {
      document.removeEventListener("visibilitychange", again);
      window.removeEventListener("focus", again);
      clearInterval(t);
    };
  }, [loadProfile]);

  // sign-in state
  useEffect(() => {
    const c = sb();
    if (!c) return;
    c.auth.getSession().then(async ({ data }) => {
      setSession(data.session);
      await loadProfile(data.session);
      setReady(true);
    });
    const { data: sub } = c.auth.onAuthStateChange((_e, s) => {
      setSession(s);
      loadProfile(s);
    });
    return () => sub.subscription.unsubscribe();
  }, [loadProfile]);

  // notifications: recent ones + live
  useEffect(() => {
    const c = sb();
    if (!c || !session) {
      setNotes([]);
      return;
    }
    c.from("notifications")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(30)
      .then(({ data }) => setNotes((data ?? []).map((n) => ({ id: n.id, title: n.title, body: n.body, at: Date.parse(n.created_at) }))));
    const ch = c
      .channel("notes")
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "notifications" }, (payload) => {
        const n = payload.new as { id: number; title: string; body: string; created_at: string; user_id: string | null };
        if (n.user_id && n.user_id !== session.user.id) return;
        setNotes((x) => [{ id: n.id, title: n.title, body: n.body, at: Date.parse(n.created_at) }, ...x].slice(0, 50));
        setUnread((u) => u + 1);
        toast(n.title, n.body ?? undefined);
        if (typeof Notification !== "undefined" && Notification.permission === "granted" && document.hidden) new Notification(n.title, { body: n.body ?? "" });
      })
      .subscribe();
    return () => {
      c.removeChannel(ch);
    };
  }, [session, toast]);

  const value = useMemo<AppState>(
    () => ({
      ready,
      session,
      profile,
      access: !supabaseReady || hasAccess(profile),
      isOwner: !supabaseReady || profile?.role === "owner",
      testMode: !supabaseReady,
      prices,
      open24,
      toast,
      notes,
      unread,
      markRead: () => setUnread(0),
      refreshProfile: () => loadProfile(session),
      accountProblem,
      signOut: async () => {
        try {
          await sb()?.auth.signOut({ scope: "local" });
        } catch {
          /* still clear below */
        }
        try {
          for (const k of Object.keys(localStorage)) if (k.startsWith("sb-")) localStorage.removeItem(k);
        } catch {}
        setSession(null);
        setProfile(null);
        setNotes([]);
        window.location.href = "/";
      },
    }),
    [ready, session, profile, accountProblem, prices, open24, toast, notes, unread, loadProfile],
  );

  return (
    <Ctx.Provider value={value}>
      {children}
      <div id="toasts" aria-live="polite">
        {toasts.map((t) => (
          <div className="toast" key={t.id}>
            <b>{t.title}</b>
            {t.body}
          </div>
        ))}
      </div>
    </Ctx.Provider>
  );
}
