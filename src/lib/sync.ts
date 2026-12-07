import "server-only";
// Runs the scanner and saves the results: new signals, status changes, setups, alerts, Telegram.
import { adminClient } from "./supabase/admin";
import { runScan } from "./scan";
import { SIGNAL_MODES } from "./engine/modes";
import type { ModeId } from "./engine/types";
import { fetchTickers } from "./market";
import { cleanSettings, SCRIPT_DEFAULTS } from "./stratSettings";
import { fmt } from "./format";
import { STATUS_TEXT, type Signal } from "./signal";

const pair = (s: string) => s;
const sideWord = (s: number) => (s === -1 ? "SHORT" : "LONG");

async function telegram(text: string) {
  const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
  const chat = process.env.TELEGRAM_CHAT_ID?.trim();
  if (!token || !chat) return;
  try {
    await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ chat_id: chat, text, disable_web_page_preview: true }),
    });
  } catch {
    /* never let Telegram stop the scan */
  }
}

export const signalText = (s: Pick<Signal, "sym" | "side" | "modeName" | "entry" | "stop" | "tp1" | "tp2" | "scoreText" | "split">) =>
  `${pair(s.sym)} ${sideWord(s.side)} · ${s.modeName}${s.scoreText ? ` · score ${s.scoreText}` : ""}\nEntry ${fmt(s.entry)} · Stop ${fmt(s.stop)}\n${s.split ? `TP1 (50%) ${fmt(s.tp1)} · TP2 ${fmt(s.tp2)}` : `Target ${fmt(s.tp2)}`}`;

export async function syncScan() {
  const db = adminClient();
  if (!db) throw new Error("Supabase is not set up yet (missing SUPABASE_SERVICE_ROLE_KEY).");

  const { data: settingsRows } = await db.from("settings").select("key,value");
  const settings = Object.fromEntries((settingsRows ?? []).map((r) => [r.key, r.value]));
  const autoMode: string = settings.auto_mode ?? "approve";
  const strat: Record<string, boolean> = settings.strategies ?? {};
  let startedAt: number = settings.scan_started_at ? Date.parse(settings.scan_started_at) : 0;
  if (!startedAt) {
    // first run: only trades from now on count, so the track record is forward-only and honest
    startedAt = Date.now();
    await db.from("settings").upsert({ key: "scan_started_at", value: new Date(startedAt).toISOString() });
  }

  const modes = SIGNAL_MODES.filter((m) => strat[m] !== false) as ModeId[];
  const opts = cleanSettings(settings.signal_opts, {
    ...SCRIPT_DEFAULTS,
    shorts: settings.sides !== "long",
    longs: settings.sides === "long" || settings.sides === "both",
  });
  const scan = await runScan(modes, undefined, opts);
  const log: string[] = [];

  // ---------- signals ----------
  const keys = scan.signals.map((s) => s.id);
  const { data: existingRows } = keys.length
    ? await db.from("signals").select("id,key,status,approved,symbol,side,mode,entry,stop,tp1,tp2,split,score_text").in("key", keys)
    : { data: [] as never[] };
  const existing = new Map((existingRows ?? []).map((r) => [r.key as string, r]));

  for (const s of scan.signals) {
    const row = existing.get(s.id);
    if (!row) {
      if (s.openedAt < startedAt) continue; // older than the scanner: not a forward signal
      if (autoMode === "off") continue;
      const approved = autoMode === "auto";
      const { data: ins, error } = await db
        .from("signals")
        .insert({
          key: s.id,
          symbol: s.sym,
          mode: s.mode,
          side: s.side,
          kind: s.kind,
          entry: s.entry,
          stop: s.stop,
          tp1: s.tp1,
          tp2: s.tp2,
          split: s.split,
          score: s.score,
          score_text: s.scoreText,
          status: s.status,
          result_r: s.resultR,
          opened_at: new Date(s.openedAt).toISOString(),
          hit1_at: s.hit1At ? new Date(s.hit1At).toISOString() : null,
          closed_at: s.closedAt ? new Date(s.closedAt).toISOString() : null,
          source: "auto",
          approved,
        })
        .select("id")
        .single();
      if (error) {
        log.push(`insert ${s.id}: ${error.message}`);
        continue;
      }
      log.push(`new ${approved ? "" : "(waiting for approval) "}${s.sym} ${sideWord(s.side)} ${s.modeName}`);
      if (approved) await announceSignal(db, { ...s, dbId: ins.id });
      else
        await db.from("notifications").insert({ user_id: await ownerId(db), audience: "Owner", title: `Approve? ${s.sym} ${sideWord(s.side).toLowerCase()}`, body: signalText(s) });
    } else if (row.status !== s.status) {
      await db
        .from("signals")
        .update({
          status: s.status,
          result_r: s.resultR,
          hit1_at: s.hit1At ? new Date(s.hit1At).toISOString() : null,
          closed_at: s.closedAt ? new Date(s.closedAt).toISOString() : null,
        })
        .eq("id", row.id);
      log.push(`update ${s.sym} ${row.status} -> ${s.status}`);
      if (row.approved) {
        const title = `${s.sym} ${sideWord(s.side).toLowerCase()}: ${STATUS_TEXT[s.status] ?? s.status}${s.resultR !== null ? ` (${s.resultR >= 0 ? "+" : ""}${s.resultR}R)` : ""}`;
        await db.from("notifications").insert({ title, body: s.modeName });
        await db.from("messages").insert({ channel: "signals", author: "Daily Break bot", role: "Bot", body: title, signal_id: row.id });
        await telegram(title);
      }
    }
  }

  // ---------- setups forming ----------
  await db.from("setups").delete().lt("until_at", new Date().toISOString());
  if (scan.setups.length) {
    const { data: known } = await db.from("setups").select("key").in("key", scan.setups.map((s) => s.key));
    const knownKeys = new Set((known ?? []).map((k) => k.key));
    await db.from("setups").upsert(
      scan.setups.map((s) => ({
        key: s.key,
        symbol: s.sym,
        mode: s.mode,
        side: s.side,
        level: s.level,
        stop: s.stop,
        tp1: s.tp1,
        tp2: s.tp2,
        score: s.score,
        score_text: s.scoreText,
        seen_at: new Date(s.seenAt).toISOString(),
        until_at: new Date(s.until).toISOString(),
        updated_at: new Date().toISOString(),
      })),
    );
    // "setup forming" alerts
    for (const s of scan.setups.filter((x) => !knownKeys.has(x.key))) {
      const { data: subs } = await db.from("alerts").select("user_id").eq("type", "setup").eq("symbol", s.sym);
      for (const a of subs ?? [])
        await db.from("notifications").insert({ user_id: a.user_id, audience: "Alert", title: `Setup forming: ${s.sym} ${sideWord(s.side).toLowerCase()} (${s.modeName})`, body: `Limit ${fmt(s.level)} · Stop ${fmt(s.stop)} · TP2 ${fmt(s.tp2)}` });
    }
  }

  // ---------- price alerts ----------
  const { data: alerts } = await db.from("alerts").select("*").in("type", ["above", "below"]).is("triggered_at", null);
  if (alerts?.length) {
    let prices: Record<string, number> = { ...scan.prices };
    if (alerts.some((a) => prices[a.symbol] === undefined)) {
      try {
        const t = await fetchTickers();
        prices = Object.fromEntries(Object.entries(t).map(([k, v]) => [k, v.price]));
      } catch {
        /* skip this round */
      }
    }
    for (const a of alerts) {
      const p = prices[a.symbol];
      if (p === undefined) continue;
      const before = a.last_price ?? p;
      const hit = a.type === "above" ? before < a.value && p >= a.value : before > a.value && p <= a.value;
      if (hit) {
        await db.from("alerts").update({ triggered_at: new Date().toISOString(), last_price: p }).eq("id", a.id);
        await db.from("notifications").insert({ user_id: a.user_id, audience: "Alert", title: `Alert: ${a.symbol} crossed ${a.type} ${fmt(a.value)}`, body: `Price now ${fmt(p)}` });
      } else await db.from("alerts").update({ last_price: p }).eq("id", a.id);
    }
  }

  return { at: scan.at, source: scan.source, signalsSeen: scan.signals.length, setups: scan.setups.length, errors: scan.errors, log };
}

async function ownerId(db: NonNullable<ReturnType<typeof adminClient>>) {
  const { data } = await db.from("profiles").select("id").eq("role", "owner").limit(1).single();
  return data?.id ?? null;
}

export async function announceSignal(db: NonNullable<ReturnType<typeof adminClient>>, s: Signal) {
  const text = signalText(s);
  await db.from("messages").insert({ channel: "signals", author: "Daily Break bot", role: "Bot", body: `New signal · ${s.sym} ${sideWord(s.side)}`, signal_id: s.dbId ?? null });
  await db.from("notifications").insert({ title: `New signal: ${s.sym} ${sideWord(s.side).toLowerCase()}`, body: text });
  const { data: subs } = await db.from("alerts").select("user_id").eq("type", "signal").eq("symbol", s.sym);
  for (const a of subs ?? []) await db.from("notifications").insert({ user_id: a.user_id, audience: "Alert", title: `Your alert: new ${s.sym} signal`, body: text });
  await telegram(`New signal\n${text}`);
}
