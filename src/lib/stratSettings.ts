// The script's "Setup" and "Confirmation" inputs, as one settings object.
import type { EngineOpts, ExitMode } from "./engine/types";
import { DEFAULT_OPTS } from "./engine/types";

export type StratSettings = Pick<
  EngineOpts,
  "shorts" | "longs" | "useFvg" | "useOb" | "exit" | "zoneLife" | "rejWait" | "entryStyle" | "retWait" | "minScore" | "wideStop" | "useDelta"
>;

/** The Pine script's own defaults (daily-break-v2.pine). */
export const SCRIPT_DEFAULTS: StratSettings = {
  shorts: true,
  longs: false,
  useFvg: DEFAULT_OPTS.useFvg,
  useOb: DEFAULT_OPTS.useOb,
  exit: "split2R",
  zoneLife: 20,
  rejWait: 0,
  entryStyle: "retest",
  retWait: 0,
  minScore: 4,
  wideStop: 0,
  useDelta: true,
};

/** Exit names as the script shows them. */
export const EXIT_OPTIONS: [ExitMode, string][] = [
  ["split2R", "Fixed 2R (50% at 1R + breakeven, rest at 2R)"],
  ["full1R", "Fixed 1R"],
  ["swing", "50% at 1R + breakeven, rest to swing low"],
  ["full2R", "Whole position at 2R (app only)"],
];

const clampInt = (v: unknown, lo: number, hi: number, d: number) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d;
};

/** Accepts anything (localStorage, database) and returns valid settings. */
export function cleanSettings(raw: unknown, base: StratSettings = SCRIPT_DEFAULTS): StratSettings {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const b = (k: keyof StratSettings) => (typeof r[k] === "boolean" ? (r[k] as boolean) : (base[k] as boolean));
  return {
    shorts: b("shorts"),
    longs: b("longs"),
    useFvg: b("useFvg"),
    useOb: b("useOb"),
    exit: EXIT_OPTIONS.some(([k]) => k === r.exit) ? (r.exit as ExitMode) : base.exit,
    zoneLife: clampInt(r.zoneLife ?? base.zoneLife, 3, 60, base.zoneLife),
    rejWait: clampInt(r.rejWait ?? base.rejWait, 0, 200, base.rejWait),
    entryStyle: r.entryStyle === "instant" || r.entryStyle === "retest" ? r.entryStyle : base.entryStyle,
    retWait: clampInt(r.retWait ?? base.retWait, 0, 96, base.retWait),
    minScore: clampInt(r.minScore ?? base.minScore, 1, 5, base.minScore),
    wideStop: Math.max(0, Number(r.wideStop ?? base.wideStop) || 0),
    useDelta: b("useDelta"),
  };
}
