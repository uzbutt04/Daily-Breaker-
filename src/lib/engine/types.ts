// Shared types for the Daily Break strategy engine.

/** One candle. `t` is the open time in milliseconds (UTC). */
export interface Candle {
  t: number;
  o: number;
  h: number;
  l: number;
  c: number;
  v: number;
  /** Taker-buy volume (Binance gives this). Lets us measure real buying minus selling. */
  tb?: number;
}

export type Tf = "1m" | "3m" | "5m" | "15m" | "30m" | "1h" | "2h" | "4h" | "6h" | "12h" | "1d" | "1w" | "1M";

export const TF_MS: Record<Tf, number> = {
  "1m": 60_000,
  "3m": 180_000,
  "5m": 300_000,
  "15m": 900_000,
  "30m": 1_800_000,
  "1h": 3_600_000,
  "2h": 7_200_000,
  "4h": 14_400_000,
  "6h": 21_600_000,
  "12h": 43_200_000,
  "1d": 86_400_000,
  "1w": 604_800_000,
  "1M": 2_592_000_000,
};

/**
 * How the trade is closed.
 * - split2R: 50% closed at 1R, stop moved to entry, the rest at 2R.
 *   (This is what the Pine script's "Fixed 2R" option really does, so it has an honest name here.)
 * - full2R: the whole position stays open until 2R or the stop. Stop is never moved.
 * - full1R: the whole position closes at 1R or the stop.
 * - swing: 50% at 1R, stop to entry, the rest at the higher-timeframe swing target (at least 1.5R).
 */
export type ExitMode = "split2R" | "full2R" | "full1R" | "swing";

export const EXIT_LABEL: Record<ExitMode, string> = {
  split2R: "50% at 1R, stop to entry, rest at 2R",
  full2R: "Whole position at 2R",
  full1R: "Whole position at 1R",
  swing: "50% at 1R, rest at the swing target",
};

export type ModeId = "D-15m" | "D-1h" | "4h-1h" | "4h-15m" | "1h-5m";

export interface ModeCfg {
  id: ModeId;
  name: string;
  htf: Tf;
  ltf: Tf;
  htfName: string;
  ltfName: string;
  /** candles to wait for a rejection after the zone is touched */
  rejW: number;
  /** how far back a lower-timeframe swing low may be (before the touch) and still count */
  inner: number;
  /** candles to wait for the retest after GET READY */
  retW: number;
  /** "wide stop" threshold in % for the confirmation score */
  wide: number;
  tested: string;
  visualOnly: boolean;
}

export interface EngineOpts {
  shorts: boolean;
  longs: boolean;
  useFvg: boolean;
  useOb: boolean;
  exit: ExitMode;
  /** zone stays valid for this many higher-timeframe candles */
  zoneLife: number;
  entryStyle: "retest" | "instant";
  minScore: number;
  useDelta: boolean;
  /**
   * Optional time limit for a trade, in lower-timeframe candles. 0 = off.
   * In the Pine script the drawing length ("Position box length") also ended trades.
   * Here drawing and trade management are separate, and trades run to stop or target by default.
   */
  maxHoldBars: number;
  /** candles to wait for a rejection after the touch (0 = the mode's own value) */
  rejWait: number;
  /** candles to wait for the retest after GET READY (0 = the mode's own value) */
  retWait: number;
  /** wide-stop threshold in % for the score (0 = the mode's own value) */
  wideStop: number;
}

export const DEFAULT_OPTS: EngineOpts = {
  shorts: true,
  longs: false,
  useFvg: true,
  useOb: true,
  exit: "split2R",
  zoneLife: 20,
  entryStyle: "retest",
  minScore: 4,
  useDelta: true,
  maxHoldBars: 0,
  rejWait: 0,
  retWait: 0,
  wideStop: 0,
};

export type ZoneState = "waiting" | "inZone" | "getReady" | "filled" | "closedThrough" | "expired" | "noRetest";

export interface Zone {
  id: number;
  side: 1 | -1;
  kind: "FVG" | "OB";
  lo: number;
  hi: number;
  /** swing target price */
  tg: number;
  t0: number;
  tEnd: number;
  state: ZoneState;
  /** time the zone stopped being active (null while active) */
  tOut: number | null;
  touchT: number | null;
  breakId: number;
}

export interface BreakEvent {
  id: number;
  side: 1 | -1;
  level: number;
  /** time of the swing candle the level comes from */
  fromT: number;
  /** time of the higher-timeframe candle that closed through it */
  t: number;
}

export interface ScoreInfo {
  score: number;
  coinTrend: boolean;
  btcTrend: boolean;
  session: boolean;
  wideStop: boolean;
  /** null = no delta data */
  delta: boolean | null;
  ok: boolean;
}

export interface GetReadyEvent {
  zoneId: number;
  side: 1 | -1;
  t: number;
  /** candle high/low, for placing the tag */
  at: number;
  level: number;
  levelKind: string;
  stop: number;
  tp1: number;
  tp2: number;
  /** time after which the setup is cancelled if price has not come back */
  until: number;
  score: ScoreInfo;
  /** resolved later: filled / noRetest / waiting */
  outcome: "waiting" | "filled" | "noRetest";
}

export type TradeStatus = "open" | "tp1" | "stop" | "breakeven" | "tp2" | "timeout";

export interface Trade {
  id: string;
  zoneId: number;
  side: 1 | -1;
  kind: "FVG" | "OB";
  /** time of the entry candle */
  t: number;
  /** candle high/low, for placing the tag */
  at: number;
  entry: number;
  stop: number;
  tp1: number;
  tp2: number;
  /** true when the exit has two parts (50% at TP1) */
  split: boolean;
  onRetest: boolean;
  score: ScoreInfo;
  /** false = score or delta filter said skip; shown greyed, no alert */
  ok: boolean;
  status: TradeStatus;
  hit1T: number | null;
  closeT: number | null;
  /** result in R (risk units), set when closed */
  resultR: number | null;
}

export interface EngineResult {
  mode: ModeCfg;
  zones: Zone[];
  breaks: BreakEvent[];
  getReadys: GetReadyEvent[];
  trades: Trade[];
  lastBreak: BreakEvent | null;
  lastFvg: Zone | null;
  lastOb: Zone | null;
  /** best thing to report for this mode right now */
  status: ModeStatus;
  lastPrice: number | null;
  lastT: number | null;
}

export interface ModeStatus {
  kind: "trade" | "getReady" | "inZone" | "waiting" | "none";
  side: 1 | -1 | 0;
  text: string;
  trade?: Trade;
  getReady?: GetReadyEvent;
  zone?: Zone;
  /** live R of an open trade */
  liveR?: number;
  /** true when the score / delta filters said skip */
  filtered?: boolean;
  /** last finished trade of this mode (any score), like the script's "last ✓ +1.3R" */
  last?: { r: number; t: number };
}
