// Draws the Daily Break overlays (zones, break line, GET READY / SHORT tags, SL / TP1 / TP2 box, LIVE R)
// as SVG on top of the chart. Mirrors the Pine script's drawings.
import type { EngineResult, Trade } from "@/lib/engine/types";
import { scoreLabel, liveR } from "@/lib/engine/dailyBreak";
import { fmt, pctOf } from "@/lib/format";

export const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

let mctx: CanvasRenderingContext2D | null = null;
const tw = (t: string, f: string) => {
  mctx ??= document.createElement("canvas").getContext("2d");
  if (!mctx) return t.length * 7;
  mctx.font = f;
  return mctx.measureText(t).width;
};

export interface Ctx {
  /** time (ms) -> x pixel, or null when off the chart */
  X: (t: number) => number | null;
  Y: (p: number) => number | null;
  W: number;
  /** time of the last bar on the chart, and the chart's bar length */
  lastT: number;
  tfMs: number;
  price: number | null;
}

const RED = "226,112,90";
const TEAL = "77,182,172";

function tag(x: number | null, y: number | null, txt: string, bg: string, fg: string, up: boolean, lift = 0) {
  if (x === null || y === null) return "";
  const f = "600 12px Inter";
  const w = tw(txt, f) + 20;
  const h = 24;
  const by = up ? y - h - 10 - lift : y + 10 + lift;
  return `<rect x="${x - w / 2}" y="${by}" width="${w}" height="${h}" rx="5" fill="${bg}"/><path d="M${x - 5} ${up ? by + h : by}L${x} ${up ? by + h + 6 : by - 6}L${x + 5} ${up ? by + h : by}Z" fill="${bg}"/><text x="${x}" y="${by + 16}" text-anchor="middle" fill="${fg}" font-size="12" font-weight="600" font-family="Inter">${esc(txt)}</text>`;
}

function plab(x: number, y: number | null, txt: string, bg: string, fg: string) {
  if (y === null) return "";
  const w = tw(txt, "600 12px Inter") + 18;
  return `<path d="M${x} ${y}L${x + 7} ${y - 11}H${x + 7 + w}a3 3 0 0 1 3 3V${y + 8}a3 3 0 0 1 -3 3H${x + 7}Z" fill="${bg}"/><text x="${x + 16}" y="${y + 4}" fill="${fg}" font-size="12" font-weight="600" font-family="Inter">${esc(txt)}</text>`;
}

function box(x1: number, x2: number, ya: number, yb: number, fill: string, extra = "") {
  const y = Math.min(ya, yb);
  return `<rect x="${x1}" y="${y}" width="${Math.max(0, x2 - x1)}" height="${Math.max(1, Math.abs(yb - ya))}" fill="${fill}" ${extra}/>`;
}

function tradeBox(c: Ctx, tr: Trade, full: boolean): string {
  let o = "";
  const col = tr.side === -1 ? RED : TEAL;
  const sideTxt = tr.side === -1 ? "SHORT" : "LONG";
  const x1 = c.X(tr.t);
  const tagY = c.Y(tr.at);
  o += tag(x1, tagY, tr.ok ? `${sideTxt} ${scoreLabel(tr.score)}` : `skip ${scoreLabel(tr.score)}`, tr.ok ? `rgb(${col})` : "rgba(154,160,166,.35)", tr.ok ? "#1A0B06" : "#C8CCC4", tr.side === -1, 26);
  if (!full || !tr.ok || x1 === null) return o;
  // the box runs until the trade closes (or a little past now while it is open)
  const endT = tr.closeT ?? Math.max(c.lastT + c.tfMs * 6, tr.t + c.tfMs * 18);
  const x2 = c.X(endT) ?? c.W - 80;
  const ye = c.Y(tr.entry), ys = c.Y(tr.stop), y1 = c.Y(tr.tp1), y2 = c.Y(tr.tp2);
  if (ye === null || ys === null || y1 === null || y2 === null) return o;
  const hit1 = tr.hit1T !== null;
  o += box(x1, x2, ys, ye, "rgba(226,112,90,.16)");
  o += box(x1, x2, ye, y1, "rgba(207,233,160,.10)");
  if (tr.split) o += box(x1, x2, y1, y2, "rgba(124,196,106,.14)");
  const ln = (y: number, stroke: string, extra = "") => `<line x1="${x1}" x2="${x2}" y1="${y}" y2="${y}" stroke="${stroke}" ${extra}/>`;
  o += ln(ys, hit1 && tr.split ? "rgba(226,112,90,.5)" : "#E2705A", `stroke-width="2"${hit1 && tr.split ? ' stroke-dasharray="6 4"' : ""}`);
  o += ln(y1, "#CFE9A0", 'stroke-width="2"');
  if (tr.split) o += ln(y2, "#7CC46A", 'stroke-width="2"');
  o += ln(ye, "rgba(255,255,255,.5)", 'stroke-dasharray="2 3"');
  if (hit1 && tr.split && tr.closeT === null) o += ln(ye, "rgba(226,112,90,.7)", 'stroke-dasharray="6 4"');
  const slTxt =
    tr.status === "stop" ? `✕ SL hit  ${fmt(tr.stop)}` : tr.status === "breakeven" ? "✓ rest closed at entry · trade done" : hit1 && tr.split ? `SL moved to entry  ${fmt(tr.entry)}` : `SL  ${fmt(tr.stop)}   −${pctOf(tr.stop, tr.entry)}`;
  o += plab(x2, ys, slTxt, hit1 && tr.split ? "rgba(226,112,90,.45)" : "#E2705A", "#1A0B06");
  const t1Txt = tr.split
    ? hit1
      ? "✓ TP1 hit · 50% closed · stop → entry"
      : `TP1 · 50%  ${fmt(tr.tp1)}   +${pctOf(tr.tp1, tr.entry)}`
    : tr.status === "tp2"
      ? "✓ TP hit · trade done"
      : `TP · 100%  ${fmt(tr.tp2)}   +${pctOf(tr.tp2, tr.entry)}`;
  o += plab(x2, y1, t1Txt + (tr.status === "timeout" ? "  · time limit" : ""), "#CFE9A0", "#0F1A06");
  if (tr.split) o += plab(x2, y2, tr.status === "tp2" ? "✓ TP2 hit · trade done" : `TP2 · 100%  ${fmt(tr.tp2)}   +${pctOf(tr.tp2, tr.entry)}`, "#7CC46A", "#0F1A06");
  o += `<text x="${x2 + 12}" y="${ye + 4}" fill="rgba(238,243,230,.75)" font-size="12" font-family="JetBrains Mono">entry ${fmt(tr.entry)}</text>`;
  if (tr.closeT === null && c.price !== null) {
    const rr = liveR(tr, c.price);
    const xl = c.X(c.lastT);
    const yl = c.Y(c.price);
    if (xl !== null) o += plab(xl + 10, yl, `LIVE  ${rr >= 0 ? "+" : ""}${rr.toFixed(2)}R`, rr >= 0 ? "#D4F27A" : "#E2705A", "#0F1A06");
  }
  return o;
}

export function strategySvg(c: Ctx, r: EngineResult, showAll: boolean): string {
  let o = "";
  const htf = r.mode.htfName;
  const lastBreak = r.lastBreak;
  // which setups to show: the latest break's (clean mode) or everything
  const breakIds = new Set<number>();
  if (showAll) r.breaks.forEach((b) => breakIds.add(b.id));
  else {
    const lastTrade = [...r.trades].reverse().find((t) => t.ok);
    const lastZoneBreak = lastTrade ? r.zones.find((z) => z.id === lastTrade.zoneId)?.breakId : undefined;
    if (lastZoneBreak) breakIds.add(lastZoneBreak);
    if (lastBreak) breakIds.add(lastBreak.id);
    r.zones.filter((z) => z.tOut === null).forEach((z) => breakIds.add(z.breakId));
  }

  for (const b of r.breaks) {
    if (!breakIds.has(b.id)) continue;
    const y = c.Y(b.level);
    const xa = c.X(b.fromT);
    const xb = c.X(b.t);
    if (y === null || xb === null) continue;
    const col = b.side === -1 ? RED : TEAL;
    o += `<line x1="${xa ?? 0}" x2="${xb}" y1="${y}" y2="${y}" stroke="rgba(${col},.6)" stroke-dasharray="6 5"/><text x="${xb + 6}" y="${y + 4}" fill="rgba(${col},.95)" font-size="12" font-family="Inter">${htf} break ${b.side === -1 ? "↓" : "↑"}</text>`;
  }

  for (const z of r.zones) {
    if (!breakIds.has(z.breakId)) continue;
    const xa = c.X(z.t0);
    const end = z.tOut ?? z.tEnd;
    const xb = c.X(end) ?? (end > c.lastT ? c.W : null);
    const ya = c.Y(z.hi);
    const yb = c.Y(z.lo);
    if (xa === null || xb === null || ya === null || yb === null) continue;
    const strong = z.kind === "FVG";
    const dead = z.state === "expired" || z.state === "closedThrough" || z.state === "noRetest";
    const col = z.side === -1 ? RED : TEAL;
    const a = dead ? 0.4 : 1;
    o += box(xa, xb, ya, yb, `rgba(${col},${(strong ? 0.11 : 0.05) * a})`, `stroke="rgba(${col},${(strong ? 0.45 : 0.25) * a})" ${strong ? "" : 'stroke-dasharray="3 3"'}`);
    const labelTop = strong === (z.side === -1);
    o += `<text x="${xa + 6}" y="${labelTop ? Math.min(ya, yb) + 14 : Math.max(ya, yb) - 5}" fill="rgba(240,150,130,${0.85 * a})" font-size="12" font-family="Inter">${htf} ${z.kind}${dead ? ` · ${z.state === "closedThrough" ? "closed through" : z.state === "noRetest" ? "no retest" : "expired"}` : ""}</text>`;
  }

  const shownZones = new Set(r.zones.filter((z) => breakIds.has(z.breakId)).map((z) => z.id));
  for (const g of r.getReadys) {
    if (!shownZones.has(g.zoneId)) continue;
    const x = c.X(g.t);
    o += tag(x, c.Y(g.at), `GET READY ${scoreLabel(g.score)}`, g.score.ok ? "rgba(212,242,122,.92)" : "rgba(154,160,166,.35)", g.score.ok ? "#0F1A06" : "#C8CCC4", g.side === -1);
    if (g.outcome !== "filled") {
      const yl = c.Y(g.level);
      const end = g.outcome === "waiting" ? g.until : Math.min(g.until, c.lastT);
      const x2 = c.X(end) ?? c.W;
      if (x !== null && yl !== null)
        o += `<line x1="${x}" x2="${x2}" y1="${yl}" y2="${yl}" stroke="rgba(212,242,122,${g.outcome === "waiting" ? 0.7 : 0.3})" stroke-dasharray="5 4"/><text x="${x + 4}" y="${yl - 5}" fill="rgba(212,242,122,.85)" font-size="11" font-family="JetBrains Mono">${g.outcome === "waiting" ? `retest ${esc(g.levelKind)} ${fmt(g.level)}` : "no retest"}</text>`;
    }
  }

  const trades = r.trades.filter((t) => shownZones.has(t.zoneId) || showAll);
  const lastOk = [...trades].reverse().find((t) => t.ok);
  for (const t of trades) o += tradeBox(c, t, showAll ? t.ok : t === lastOk);
  return `<g style="pointer-events:none">${o}</g>`;
}
