"use client";
// The indicator library: built-ins, the owner's own Pine-style scripts, and the owner's on/off switches
// (for himself and for members) for every indicator and every Daily Break mode.
// Saved in Supabase when it is connected, otherwise in this browser (test mode).
import { useCallback, useEffect, useState } from "react";
import { sb } from "./supabase/browser";
import { BUILTINS } from "./pine/library";
import { MODES } from "./engine/modes";
import type { ModeId } from "./engine/types";

export interface ScriptRow {
  id: string;
  name: string;
  source: string;
  members: boolean;
  owner_on: boolean;
  updated_at?: string;
}
export interface Access {
  owner: boolean;
  members: boolean;
}
export type AccessMap = Record<string, Access>;

/** Indicators that are not Pine scripts. */
export const NATIVE = [
  { key: "native:db", name: "Daily Break signals and levels", about: "Your Daily Break script, built into the app: zones, GET READY, entries, stop and targets." },
  { key: "native:vol", name: "Volume", about: "Volume bars at the bottom of the chart." },
];

export const indKey = {
  builtin: (k: string) => `builtin:${k}`,
  script: (id: string) => `script:${id}`,
};

const LS_SCRIPTS = "db.scripts";
const LS_ACCESS = "db.indicator_access";
const LS_MODES = "db.mode_access";

const readLs = <T,>(k: string, d: T): T => {
  try {
    const v = localStorage.getItem(k);
    return v ? (JSON.parse(v) as T) : d;
  } catch {
    return d;
  }
};

export async function listScripts(): Promise<ScriptRow[]> {
  const c = sb();
  if (!c) return readLs<ScriptRow[]>(LS_SCRIPTS, []);
  const { data, error } = await c.from("scripts").select("id,name,source,members,owner_on,updated_at").order("name");
  if (error) return [];
  return (data ?? []).map((r) => ({ ...r, id: String(r.id) })) as ScriptRow[];
}

export async function saveScript(s: Omit<ScriptRow, "id"> & { id?: string }): Promise<{ row?: ScriptRow; error?: string }> {
  const c = sb();
  const now = new Date().toISOString();
  if (!c) {
    const all = readLs<ScriptRow[]>(LS_SCRIPTS, []);
    const row: ScriptRow = { ...s, id: s.id ?? `local${Date.now()}`, updated_at: now };
    const next = s.id ? all.map((x) => (x.id === s.id ? row : x)) : [...all, row];
    localStorage.setItem(LS_SCRIPTS, JSON.stringify(next));
    window.dispatchEvent(new Event("db-indlib"));
    return { row };
  }
  const body = { name: s.name, source: s.source, members: s.members, owner_on: s.owner_on, updated_at: now };
  const q = s.id ? c.from("scripts").update(body).eq("id", s.id).select().single() : c.from("scripts").insert(body).select().single();
  const { data, error } = await q;
  if (error) return { error: /relation .*scripts|schema cache/i.test(error.message) ? "The scripts table is missing. Run the latest supabase/schema.sql in Supabase → SQL Editor once." : error.message };
  window.dispatchEvent(new Event("db-indlib"));
  return { row: { ...(data as ScriptRow), id: String(data.id) } };
}

export async function deleteScript(id: string) {
  const c = sb();
  if (!c) localStorage.setItem(LS_SCRIPTS, JSON.stringify(readLs<ScriptRow[]>(LS_SCRIPTS, []).filter((x) => x.id !== id)));
  else await c.from("scripts").delete().eq("id", id);
  window.dispatchEvent(new Event("db-indlib"));
}

async function readSetting<T>(key: string, ls: string, d: T): Promise<T> {
  const c = sb();
  if (!c) return readLs<T>(ls, d);
  const { data } = await c.from("settings").select("value").eq("key", key).maybeSingle();
  return (data?.value as T) ?? d;
}

export async function writeSetting(key: "indicator_access" | "mode_access", value: unknown): Promise<string | null> {
  const c = sb();
  if (!c) {
    localStorage.setItem(key === "indicator_access" ? LS_ACCESS : LS_MODES, JSON.stringify(value));
    window.dispatchEvent(new Event("db-indlib"));
    return null;
  }
  const { error } = await c.from("settings").upsert({ key, value });
  window.dispatchEvent(new Event("db-indlib"));
  return error?.message ?? null;
}

/** Everything the chart and the console need about indicators and modes. */
export function useIndicatorLib(isOwner: boolean) {
  const [scripts, setScripts] = useState<ScriptRow[]>([]);
  const [access, setAccess] = useState<AccessMap>({});
  const [modeAccess, setModeAccess] = useState<Partial<Record<ModeId, Access>>>({});
  const [ready, setReady] = useState(false);

  const reload = useCallback(async () => {
    const [s, a, m] = await Promise.all([listScripts(), readSetting<AccessMap>("indicator_access", LS_ACCESS, {}), readSetting<Partial<Record<ModeId, Access>>>("mode_access", LS_MODES, {})]);
    setScripts(s);
    setAccess(a ?? {});
    setModeAccess(m ?? {});
    setReady(true);
  }, []);
  useEffect(() => {
    reload();
    const h = () => reload();
    window.addEventListener("db-indlib", h);
    return () => window.removeEventListener("db-indlib", h);
  }, [reload]);

  const accessOf = (key: string): Access => {
    if (key.startsWith("script:")) {
      const s = scripts.find((x) => indKey.script(x.id) === key);
      return { owner: s?.owner_on ?? true, members: s?.members ?? false };
    }
    return { owner: access[key]?.owner ?? true, members: access[key]?.members ?? true };
  };
  /** may the current viewer use this indicator? */
  const allowed = (key: string) => {
    const a = accessOf(key);
    if (key.startsWith("script:") && !scripts.some((x) => indKey.script(x.id) === key)) return false;
    return isOwner ? a.owner : a.members;
  };
  const modeOf = (id: ModeId): Access => ({ owner: modeAccess[id]?.owner ?? true, members: modeAccess[id]?.members ?? true });
  const allowedModes = MODES.map((m) => m.id).filter((id) => (isOwner ? modeOf(id).owner : modeOf(id).members));

  const setAccessFor = async (key: string, who: keyof Access, on: boolean) => {
    if (key.startsWith("script:")) {
      const s = scripts.find((x) => indKey.script(x.id) === key);
      if (!s) return "Script not found";
      const r = await saveScript({ ...s, [who === "owner" ? "owner_on" : "members"]: on });
      return r.error ?? null;
    }
    const next = { ...access, [key]: { ...accessOf(key), [who]: on } };
    setAccess(next);
    return writeSetting("indicator_access", next);
  };
  const setModeFor = async (id: ModeId, who: keyof Access, on: boolean) => {
    const next = { ...modeAccess, [id]: { ...modeOf(id), [who]: on } };
    setModeAccess(next);
    return writeSetting("mode_access", next);
  };

  const catalog = [
    ...NATIVE.map((x) => ({ key: x.key, name: x.name, about: x.about, kind: "native" as const })),
    ...BUILTINS.map((b) => ({ key: indKey.builtin(b.key), name: b.name, about: b.about, kind: "builtin" as const })),
    ...scripts.map((s) => ({ key: indKey.script(s.id), name: s.name, about: "Your own script", kind: "script" as const })),
  ];

  return { ready, scripts, catalog, accessOf, allowed, allowedModes, modeOf, setAccessFor, setModeFor, reload };
}
