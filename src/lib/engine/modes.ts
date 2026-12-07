import type { ModeCfg, ModeId, Tf } from "./types";

// Same five modes and default settings as the Pine script (daily-break-v2.pine).
// "tested" lines repeat what the script's own notes say. They are not verified by this app.
export const MODES: ModeCfg[] = [
  { id: "D-15m", name: "Daily → 15m", htf: "1d", ltf: "15m", htfName: "Daily", ltfName: "15m", rejW: 96, inner: 12, retW: 96, wide: 5.7, tested: "script notes: 66% at 1R, score 4+", visualOnly: false },
  { id: "D-1h", name: "Daily → 1H", htf: "1d", ltf: "1h", htfName: "Daily", ltfName: "1H", rejW: 24, inner: 3, retW: 24, wide: 5.7, tested: "script notes: 63% at 1R, score 4+", visualOnly: false },
  { id: "4h-1h", name: "4H → 1H", htf: "4h", ltf: "1h", htfName: "4H", ltfName: "1H", rejW: 8, inner: 2, retW: 4, wide: 2.3, tested: "script notes: 65% at 1R, score 4+", visualOnly: false },
  { id: "4h-15m", name: "4H → 15m", htf: "4h", ltf: "15m", htfName: "4H", ltfName: "15m", rejW: 32, inner: 8, retW: 16, wide: 2.3, tested: "script notes: about 53%, visual only", visualOnly: true },
  { id: "1h-5m", name: "1H → 5m", htf: "1h", ltf: "5m", htfName: "1H", ltfName: "5m", rejW: 24, inner: 6, retW: 12, wide: 1.0, tested: "script notes: about 50%, visual only", visualOnly: true },
];

export const modeById = (id: ModeId) => MODES.find((m) => m.id === id) ?? MODES[1];

/** Which mode to draw by default on a chart timeframe. */
export function defaultModeForTf(tf: Tf): ModeId {
  if (tf === "1m" || tf === "3m" || tf === "5m") return "1h-5m";
  if (tf === "15m" || tf === "30m") return "D-15m";
  return "D-1h";
}

/** Modes the server scans for signals (the ones the script marks as tradeable). */
export const SIGNAL_MODES: ModeId[] = ["D-1h", "4h-1h", "D-15m"];
