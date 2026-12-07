"use client";
import type { Signal } from "@/lib/signal";
import { STATUS_TEXT } from "@/lib/signal";
import { fmt, plain } from "@/lib/format";

export const SideP = ({ side }: { side: number }) => <span className={`pill ${side === -1 ? "short" : "long"}`}>{side === -1 ? "SHORT" : "LONG"}</span>;

export function Lv4({ s }: { s: Pick<Signal, "entry" | "stop" | "tp1" | "tp2" | "split"> }) {
  return (
    <div className="lv4">
      <div>
        <span>Entry</span>
        <b>{fmt(s.entry)}</b>
      </div>
      <div>
        <span>Stop</span>
        <b className="dn">{fmt(s.stop)}</b>
      </div>
      <div>
        <span>{s.split ? "Target 1 (1R, 50%)" : "Target"}</span>
        <b className="up">{fmt(s.split ? s.tp1 : s.tp2)}</b>
      </div>
      <div>
        <span>{s.split ? "Target 2 (rest)" : "Risk : reward"}</span>
        <b className="up">{s.split ? fmt(s.tp2) : `1 : ${(Math.abs(s.tp2 - s.entry) / Math.abs(s.entry - s.stop)).toFixed(1)}`}</b>
      </div>
    </div>
  );
}

export const statusText = (s: Signal) => STATUS_TEXT[s.status] ?? s.status;

export const copyText = (s: Pick<Signal, "sym" | "side" | "entry" | "stop" | "tp1" | "tp2" | "split">) =>
  `${s.sym} ${s.side === -1 ? "SHORT" : "LONG"} entry ${plain(s.entry)} stop ${plain(s.stop)} ${s.split ? `TP1 ${plain(s.tp1)} TP2 ${plain(s.tp2)}` : `TP ${plain(s.tp2)}`}`;

export async function copy(text: string, toast: (t: string, b?: string) => void) {
  try {
    await navigator.clipboard.writeText(text);
    toast("Copied", text);
  } catch {
    toast("Levels", text);
  }
}
