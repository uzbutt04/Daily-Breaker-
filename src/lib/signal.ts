// The signal shape shown in the app (from the scanner or from the database).
import type { Trade, GetReadyEvent, ModeId } from "./engine/types";
import { modeById } from "./engine/modes";
import { scoreLabel } from "./engine/dailyBreak";

export interface Signal {
  id: string;
  dbId?: number;
  sym: string;
  mode: string;
  modeName: string;
  side: 1 | -1;
  kind: string;
  entry: number;
  stop: number;
  tp1: number;
  tp2: number;
  split: boolean;
  score: number | null;
  scoreText: string;
  status: string;
  resultR: number | null;
  openedAt: number;
  hit1At: number | null;
  closedAt: number | null;
  source: "auto" | "manual";
  note?: string | null;
  approved?: boolean;
}

export interface Setup {
  key: string;
  sym: string;
  mode: string;
  modeName: string;
  side: 1 | -1;
  level: number;
  stop: number;
  tp1: number;
  tp2: number;
  scoreText: string;
  score: number;
  seenAt: number;
  until: number;
}

export function tradeToSignal(sym: string, modeId: ModeId, t: Trade): Signal {
  return {
    id: t.id,
    sym,
    mode: modeId,
    modeName: modeById(modeId).name,
    side: t.side,
    kind: t.kind,
    entry: t.entry,
    stop: t.stop,
    tp1: t.tp1,
    tp2: t.tp2,
    split: t.split,
    score: t.score.score,
    scoreText: scoreLabel(t.score),
    status: t.status,
    resultR: t.resultR,
    openedAt: t.t,
    hit1At: t.hit1T,
    closedAt: t.closeT,
    source: "auto",
  };
}

export function getReadyToSetup(sym: string, modeId: ModeId, g: GetReadyEvent): Setup {
  return {
    key: `${modeId}:${sym}:${g.t}`,
    sym,
    mode: modeId,
    modeName: modeById(modeId).name,
    side: g.side,
    level: g.level,
    stop: g.stop,
    tp1: g.tp1,
    tp2: g.tp2,
    score: g.score.score,
    scoreText: scoreLabel(g.score),
    seenAt: g.t,
    until: g.until,
  };
}

export const isLive = (s: Signal) => s.status === "open" || s.status === "tp1";

export const STATUS_TEXT: Record<string, string> = {
  open: "Live",
  tp1: "Target 1 hit · stop at entry",
  stop: "Stopped out",
  breakeven: "Target 1, then breakeven",
  tp2: "Target hit",
  timeout: "Time limit",
  cancelled: "Cancelled",
};

/** Row from the `signals` table -> Signal */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function rowToSignal(r: any): Signal {
  return {
    id: r.key ?? `db-${r.id}`,
    dbId: r.id,
    sym: r.symbol,
    mode: r.mode,
    modeName: r.mode === "manual" ? "Manual" : modeById(r.mode as ModeId).name,
    side: r.side,
    kind: r.kind ?? "",
    entry: r.entry,
    stop: r.stop,
    tp1: r.tp1,
    tp2: r.tp2,
    split: r.split,
    score: r.score,
    scoreText: r.score_text ?? "",
    status: r.status,
    resultR: r.result_r,
    openedAt: Date.parse(r.opened_at),
    hit1At: r.hit1_at ? Date.parse(r.hit1_at) : null,
    closedAt: r.closed_at ? Date.parse(r.closed_at) : null,
    source: r.source,
    note: r.note,
    approved: r.approved,
  };
}
