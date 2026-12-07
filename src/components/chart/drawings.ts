// The member's own drawings (trend line, ray, lines, rectangle, Fibonacci, long/short box, text).
// Points are stored as time + price, so drawings stay in place on every timeframe and after reloads.
import { esc } from "./overlay";
import { fmt } from "@/lib/format";

export type ToolId = "cursor" | "trend" | "ray" | "hline" | "vline" | "rect" | "fib" | "long" | "short" | "text";
export interface Pt {
  t: number;
  p: number;
}
export interface Drawing {
  t: ToolId;
  a: Pt;
  b: Pt | null;
  c: string;
  txt?: string;
}

export const ICON: Record<string, string> = {
  cursor: '<path d="M5 3l14 8-6 2-2 6z"/>',
  trend: '<path d="M4 19L20 5"/><circle cx="4" cy="19" r="1.6"/><circle cx="20" cy="5" r="1.6"/>',
  ray: '<path d="M4 18L21 7"/><circle cx="4" cy="18" r="1.6"/><circle cx="11" cy="13.5" r="1.6"/>',
  hline: '<path d="M3 12h18"/><circle cx="12" cy="12" r="1.6"/>',
  vline: '<path d="M12 3v18"/><circle cx="12" cy="12" r="1.6"/>',
  rect: '<rect x="4" y="6" width="16" height="12" rx="1"/>',
  fib: '<path d="M3 5h18M3 9.5h18M3 13h18M3 19h18"/>',
  long: '<rect x="4" y="4" width="16" height="8"/><rect x="4" y="12" width="16" height="5"/><path d="M8 9l2-2 2 2"/>',
  short: '<rect x="4" y="7" width="16" height="5"/><rect x="4" y="12" width="16" height="8"/><path d="M8 15l2 2 2-2"/>',
  text: '<path d="M5 6h14M12 6v13"/>',
  magnet: '<path d="M6 4v8a6 6 0 0012 0V4M6 8h4M14 8h4"/>',
  eye: '<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  undo: '<path d="M9 14L4 9l5-5"/><path d="M4 9h10a6 6 0 010 12h-3"/>',
  trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>',
};

export const TOOLS: [ToolId, string][] = [
  ["cursor", "Pointer"],
  ["trend", "Trend line"],
  ["ray", "Ray"],
  ["hline", "Horizontal line"],
  ["vline", "Vertical line"],
  ["rect", "Rectangle"],
  ["fib", "Fibonacci retracement"],
  ["long", "Long position"],
  ["short", "Short position"],
  ["text", "Text note"],
];

export const COLORS = ["#D4F27A", "#EEF3E6", "#A8E26F", "#E2705A", "#7FA8E8"];
const FIB = [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1];

export function shapeSvg(d: Drawing, i: number, sel: number, X: (t: number) => number | null, Y: (p: number) => number | null, W: number, H: number): string {
  const xa = X(d.a.t);
  const ya = Y(d.a.p);
  if (xa === null || ya === null) return "";
  const s = i === sel;
  const c = d.c;
  const sw = s ? 2.2 : 1.5;
  let o = "";
  let hit = "";
  const hd = (x: number, y: number) => (s ? `<circle cx="${x}" cy="${y}" r="4.5" fill="#0B140F" stroke="${c}" stroke-width="1.5"/>` : "");
  const xb = d.b ? (X(d.b.t) ?? xa) : xa;
  const yb = d.b ? (Y(d.b.p) ?? ya) : ya;
  if (d.t === "trend") {
    o = `<line x1="${xa}" y1="${ya}" x2="${xb}" y2="${yb}" stroke="${c}" stroke-width="${sw}"/>${hd(xa, ya)}${hd(xb, yb)}`;
    hit = `<line class="hit" x1="${xa}" y1="${ya}" x2="${xb}" y2="${yb}" stroke="transparent" stroke-width="12"/>`;
  } else if (d.t === "ray") {
    const k = xb === xa ? 0 : (yb - ya) / (xb - xa);
    const dir = xb >= xa ? 1 : -1;
    const xe = dir > 0 ? W : 0;
    const ye = ya + k * (xe - xa);
    o = `<line x1="${xa}" y1="${ya}" x2="${xe}" y2="${ye}" stroke="${c}" stroke-width="${sw}"/>${hd(xa, ya)}${hd(xb, yb)}`;
    hit = `<line class="hit" x1="${xa}" y1="${ya}" x2="${xe}" y2="${ye}" stroke="transparent" stroke-width="12"/>`;
  } else if (d.t === "hline") {
    o = `<line x1="0" y1="${ya}" x2="${W}" y2="${ya}" stroke="${c}" stroke-width="${sw}"/><text x="8" y="${ya - 6}" fill="${c}" font-size="11" font-family="JetBrains Mono">${fmt(d.a.p)}</text>`;
    hit = `<line class="hit" x1="0" y1="${ya}" x2="${W}" y2="${ya}" stroke="transparent" stroke-width="12"/>`;
  } else if (d.t === "vline") {
    o = `<line x1="${xa}" y1="0" x2="${xa}" y2="${H}" stroke="${c}" stroke-width="${sw}"/>`;
    hit = `<line class="hit" x1="${xa}" y1="0" x2="${xa}" y2="${H}" stroke="transparent" stroke-width="12"/>`;
  } else if (d.t === "rect") {
    const x = Math.min(xa, xb), y = Math.min(ya, yb), w = Math.abs(xb - xa), h = Math.abs(yb - ya);
    o = `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${c}" fill-opacity=".12" stroke="${c}" stroke-width="${sw}"/>${hd(xa, ya)}${hd(xb, yb)}`;
    hit = `<rect class="hitf" x="${x}" y="${y}" width="${w}" height="${h}" fill="transparent"/>`;
  } else if (d.t === "fib" && d.b) {
    const x1 = Math.min(xa, xb), x2 = Math.max(xa, xb);
    FIB.forEach((f, j) => {
      const pr = d.b!.p - (d.b!.p - d.a.p) * f;
      const y = Y(pr);
      if (y === null) return;
      if (j < FIB.length - 1) {
        const y2 = Y(d.b!.p - (d.b!.p - d.a.p) * FIB[j + 1]);
        if (y2 !== null) o += `<rect x="${x1}" y="${Math.min(y, y2)}" width="${x2 - x1}" height="${Math.abs(y2 - y)}" fill="${c}" fill-opacity="${j % 2 ? 0.05 : 0.1}"/>`;
      }
      o += `<line x1="${x1}" y1="${y}" x2="${x2}" y2="${y}" stroke="${c}" stroke-width="${f === 0.618 || f === 0.5 ? 1.6 : 1}"/><text x="${x1 + 4}" y="${y - 4}" fill="${c}" font-size="11" font-family="JetBrains Mono">${f} (${fmt(pr)})</text>`;
    });
    o += `<line x1="${xa}" y1="${ya}" x2="${xb}" y2="${yb}" stroke="${c}" stroke-dasharray="4 4" stroke-opacity=".6"/>${hd(xa, ya)}${hd(xb, yb)}`;
    hit = `<rect class="hitf" x="${x1}" y="${Math.min(ya, yb)}" width="${x2 - x1}" height="${Math.abs(yb - ya)}" fill="transparent"/>`;
  } else if ((d.t === "long" || d.t === "short") && d.b) {
    const up = d.t === "long" ? 1 : -1;
    const e = d.a.p;
    const r = Math.abs(d.b.p - e) || e * 0.005;
    const st = e - up * r, tg = e + up * 2 * r;
    const x1 = Math.min(xa, xb), w = Math.max(Math.abs(xb - xa), 60);
    const ye = Y(e), ys = Y(st), yt = Y(tg);
    if (ye === null || ys === null || yt === null) return "";
    o =
      `<rect x="${x1}" y="${Math.min(ye, ys)}" width="${w}" height="${Math.abs(ys - ye)}" fill="#E2705A" fill-opacity=".22"/><rect x="${x1}" y="${Math.min(ye, yt)}" width="${w}" height="${Math.abs(yt - ye)}" fill="#A8E26F" fill-opacity=".2"/><line x1="${x1}" x2="${x1 + w}" y1="${ye}" y2="${ye}" stroke="#EEF3E6" stroke-width="${sw}"/>` +
      `<text x="${x1 + 6}" y="${yt + (up > 0 ? 14 : -6)}" fill="#C4EE96" font-size="11" font-family="JetBrains Mono">Target ${fmt(tg)} (2R)</text><text x="${x1 + 6}" y="${ys + (up > 0 ? -6 : 14)}" fill="#F3A190" font-size="11" font-family="JetBrains Mono">Stop ${fmt(st)}</text><text x="${x1 + 6}" y="${ye - 5}" fill="#EEF3E6" font-size="11" font-family="JetBrains Mono">${up > 0 ? "Long" : "Short"} ${fmt(e)} · R:R 2.0</text>`;
    hit = `<rect class="hitf" x="${x1}" y="${Math.min(ys, yt)}" width="${w}" height="${Math.abs(yt - ys)}" fill="transparent"/>`;
  } else if (d.t === "text") {
    const txt = d.txt ?? "";
    o = `<text x="${xa}" y="${ya}" fill="${c}" font-size="14" font-family="Inter" font-weight="600"${s ? ' text-decoration="underline"' : ""}>${esc(txt)}</text>`;
    hit = `<rect class="hitf" x="${xa}" y="${ya - 15}" width="${txt.length * 8 + 8}" height="20" fill="transparent"/>`;
  }
  return `<g data-i="${i}">${o}${hit}</g>`;
}
