// The member's own drawings, TradingView style: lines, channels, shapes, Fibonacci, position boxes,
// measuring tools, brush, text and markers. Points are stored as time + price, so drawings stay in place
// on every timeframe and after reloads. Every drawing can be selected, moved, reshaped, recoloured and locked.
import { esc } from "./overlay";
import { fmt } from "@/lib/format";

export type ToolId =
  | "cursor"
  | "trend"
  | "ray"
  | "extended"
  | "arrow"
  | "hline"
  | "hray"
  | "vline"
  | "cross"
  | "channel"
  | "fib"
  | "fibext"
  | "rect"
  | "ellipse"
  | "triangle"
  | "brush"
  | "long"
  | "short"
  | "prange"
  | "drange"
  | "measure"
  | "text"
  | "callout"
  | "arrowup"
  | "arrowdown"
  | "alert"
  | "zoom";

export interface Pt {
  t: number;
  p: number;
}
export type LineStyle = "solid" | "dash" | "dot";
export interface Drawing {
  id: string;
  t: ToolId;
  pts: Pt[];
  c: string;
  w?: number;
  s?: LineStyle;
  txt?: string;
  locked?: boolean;
}

/** How many clicks a tool needs (0 = freehand). */
export const POINTS: Partial<Record<ToolId, number>> = {
  hline: 1, hray: 1, vline: 1, cross: 1, text: 1, arrowup: 1, arrowdown: 1, alert: 1,
  trend: 2, ray: 2, extended: 2, arrow: 2, rect: 2, ellipse: 2, fib: 2, long: 2, short: 2, prange: 2, drange: 2, measure: 2, callout: 2, zoom: 2,
  channel: 3, triangle: 3, fibext: 3,
  brush: 0,
};

export const ICON: Record<string, string> = {
  cursor: '<path d="M5 3l14 8-6 2-2 6z"/>',
  cross: '<path d="M12 3v18M3 12h18"/>',
  trend: '<path d="M4 19L20 5"/><circle cx="4" cy="19" r="1.6"/><circle cx="20" cy="5" r="1.6"/>',
  ray: '<path d="M4 18L21 7"/><circle cx="4" cy="18" r="1.6"/><circle cx="11" cy="13.5" r="1.6"/>',
  extended: '<path d="M2 20L22 4"/><circle cx="8" cy="15.2" r="1.6"/><circle cx="16" cy="8.8" r="1.6"/>',
  arrow: '<path d="M4 20L19 5M11 5h8v8"/>',
  hline: '<path d="M3 12h18"/><circle cx="12" cy="12" r="1.6"/>',
  hray: '<path d="M7 12h14"/><circle cx="6" cy="12" r="1.6"/>',
  vline: '<path d="M12 3v18"/><circle cx="12" cy="12" r="1.6"/>',
  channel: '<path d="M3 15L17 5M7 20L21 10"/><circle cx="3" cy="15" r="1.4"/><circle cx="21" cy="10" r="1.4"/>',
  fib: '<path d="M3 5h18M3 9.5h18M3 13h18M3 19h18"/>',
  fibext: '<path d="M3 19l6-9 4 5M14 5h7M14 9h7M14 13h7"/>',
  rect: '<rect x="4" y="6" width="16" height="12" rx="1"/>',
  ellipse: '<ellipse cx="12" cy="12" rx="9" ry="6"/>',
  triangle: '<path d="M12 4l9 16H3z"/>',
  brush: '<path d="M4 18c3 0 3-4 6-4s3 4 6 2 2-8 4-10"/>',
  long: '<rect x="4" y="4" width="16" height="8"/><rect x="4" y="12" width="16" height="5"/><path d="M8 9l2-2 2 2"/>',
  short: '<rect x="4" y="7" width="16" height="5"/><rect x="4" y="12" width="16" height="8"/><path d="M8 15l2 2 2-2"/>',
  prange: '<path d="M12 4v16M8 7l4-3 4 3M8 17l4 3 4-3M4 4h16M4 20h16"/>',
  drange: '<path d="M4 12h16M7 8l-3 4 3 4M17 8l3 4-3 4M4 4v16M20 4v16"/>',
  measure: '<path d="M3 17L17 3l4 4L7 21z"/><path d="M7 13l2 2M10 10l2 2M13 7l2 2"/>',
  text: '<path d="M5 6h14M12 6v13"/>',
  callout: '<path d="M4 5h16v10H10l-5 4v-4H4z"/>',
  arrowup: '<path d="M12 4l7 8h-4v8H9v-8H5z"/>',
  arrowdown: '<path d="M12 20l7-8h-4V4H9v8H5z"/>',
  alert: '<path d="M6 16V11a6 6 0 0112 0v5l1.5 2h-15z"/><path d="M10 20a2 2 0 004 0"/>',
  zoom: '<circle cx="11" cy="11" r="6"/><path d="M20 20l-4.5-4.5M8.5 11h5M11 8.5v5"/>',
  zoomout: '<circle cx="11" cy="11" r="6"/><path d="M20 20l-4.5-4.5M8.5 11h5"/>',
  magnet: '<path d="M6 4v8a6 6 0 0012 0V4M6 8h4M14 8h4"/>',
  keep: '<path d="M7 11V8a5 5 0 0110 0"/><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M12 14v3"/>',
  lock: '<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 018 0v3"/>',
  eye: '<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  undo: '<path d="M9 14L4 9l5-5"/><path d="M4 9h10a6 6 0 010 12h-3"/>',
  redo: '<path d="M15 14l5-5-5-5"/><path d="M20 9H10a6 6 0 000 12h3"/>',
  trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>',
  clone: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 00-1-1H5a1 1 0 00-1 1v10a1 1 0 001 1h3"/>',
  edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/>',
};

/** Toolbar groups, like TradingView's left bar. The first tool is the group's default. */
export const GROUPS: { id: string; label: string; tools: [ToolId, string, string?][] }[] = [
  { id: "cur", label: "Cursor", tools: [["cursor", "Pointer"]] },
  {
    id: "lines",
    label: "Trend line tools",
    tools: [
      ["trend", "Trend line", "Alt+T"],
      ["ray", "Ray"],
      ["extended", "Extended line"],
      ["arrow", "Arrow"],
      ["hline", "Horizontal line", "Alt+H"],
      ["hray", "Horizontal ray", "Alt+J"],
      ["vline", "Vertical line", "Alt+V"],
      ["cross", "Cross line", "Alt+C"],
      ["channel", "Parallel channel"],
    ],
  },
  {
    id: "fibs",
    label: "Fibonacci tools",
    tools: [
      ["fib", "Fib retracement", "Alt+F"],
      ["fibext", "Trend-based Fib extension"],
    ],
  },
  {
    id: "shapes",
    label: "Shapes and brush",
    tools: [
      ["rect", "Rectangle", "Alt+R"],
      ["ellipse", "Ellipse"],
      ["triangle", "Triangle"],
      ["brush", "Brush"],
    ],
  },
  {
    id: "proj",
    label: "Forecasting and measuring",
    tools: [
      ["long", "Long position"],
      ["short", "Short position"],
      ["measure", "Date and price range", "Shift+drag"],
      ["prange", "Price range"],
      ["drange", "Date range"],
    ],
  },
  {
    id: "notes",
    label: "Text and markers",
    tools: [
      ["text", "Text"],
      ["callout", "Callout"],
      ["arrowup", "Arrow mark up"],
      ["arrowdown", "Arrow mark down"],
    ],
  },
  { id: "alert", label: "Alert", tools: [["alert", "Alert: click a price", "Alt+A"]] },
  { id: "zoom", label: "Zoom", tools: [["zoom", "Zoom in: drag an area"]] },
];

export const toolName = (t: ToolId) => GROUPS.flatMap((g) => g.tools).find((x) => x[0] === t)?.[1] ?? t;

export const COLORS = ["#E7C26B", "#F4F1EA", "#2ED6A0", "#FF5C72", "#7AA7FF", "#8C7BFF", "#F59E42", "#4FD1E8"];
const FIB = [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1, 1.618];
const FIB_COL = ["#8E95A8", "#FF5C72", "#F59E42", "#2ED6A0", "#E7C26B", "#4FD1E8", "#8E95A8", "#8C7BFF"];
const FIBX = [0, 0.382, 0.618, 1, 1.272, 1.618, 2.618];

export const newId = () => Math.random().toString(36).slice(2, 10);

/** Old saved drawings used {a, b}. Turn them into the new {pts} shape. */
export function migrate(raw: unknown): Drawing[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((d) => {
      if (!d || typeof d !== "object") return null;
      const o = d as Record<string, unknown> & { a?: Pt; b?: Pt | null; pts?: Pt[] };
      if (Array.isArray(o.pts)) return { ...(o as unknown as Drawing), id: (o.id as string) || newId() };
      if (!o.a) return null;
      const pts = [o.a];
      if (o.b) pts.push(o.b);
      const t = o.t as ToolId;
      if ((t === "long" || t === "short") && o.b) {
        const r = Math.abs(o.b.p - o.a.p);
        const up = t === "long" ? 1 : -1;
        pts[1] = { t: o.b.t, p: o.a.p - up * r };
        pts.push({ t: o.b.t, p: o.a.p + up * 2 * r });
      }
      return { id: newId(), t, pts, c: (o.c as string) || COLORS[0], txt: o.txt as string | undefined } as Drawing;
    })
    .filter(Boolean) as Drawing[];
}

export interface View {
  X: (t: number) => number | null;
  Y: (p: number) => number | null;
  W: number;
  H: number;
  /** bar length in ms, for date ranges */
  tfMs: number;
}

const dashOf = (s?: LineStyle) => (s === "dash" ? ' stroke-dasharray="7 5"' : s === "dot" ? ' stroke-dasharray="1.5 4" stroke-linecap="round"' : "");
const txt = (x: number, y: number, s: string, fill: string, extra = "") => `<text x="${x}" y="${y}" fill="${fill}" font-size="11.5" font-family="JetBrains Mono, monospace"${extra}>${esc(s)}</text>`;
const pill = (x: number, y: number, s: string, bg: string, fg = "#0A0B10") => {
  const w = s.length * 7 + 14;
  return `<rect x="${x - w / 2}" y="${y - 11}" width="${w}" height="22" rx="5" fill="${bg}"/><text x="${x}" y="${y + 4}" text-anchor="middle" fill="${fg}" font-size="11.5" font-weight="600" font-family="Inter, sans-serif">${esc(s)}</text>`;
};
const pctStr = (a: number, b: number) => `${b >= a ? "+" : "−"}${Math.abs((b / a - 1) * 100).toFixed(2)}%`;
const span = (ms: number) => {
  const m = Math.round(Math.abs(ms) / 60000);
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  if (h < 48) return `${h}h ${m % 60 ? `${m % 60}m` : ""}`.trim();
  const d = Math.floor(h / 24);
  return `${d}d ${h % 24 ? `${h % 24}h` : ""}`.trim();
};

/** Screen points of a drawing's handles, in the same order as applyHandle expects. */
function handles(d: Drawing, v: View): [number, number][] {
  const P = d.pts.map((p) => [v.X(p.t), v.Y(p.p)] as [number | null, number | null]);
  const ok = P.every((p) => p[0] !== null && p[1] !== null);
  const xs = P.map((p) => p[0] as number), ys = P.map((p) => p[1] as number);
  switch (d.t) {
    case "hline":
      return P[0][1] === null ? [] : [[v.W / 2, ys[0]]];
    case "vline":
      return P[0][0] === null ? [] : [[xs[0], v.H / 2]];
    case "rect":
    case "ellipse":
    case "measure":
    case "prange":
    case "drange":
      return ok ? [[xs[0], ys[0]], [xs[1], ys[1]], [xs[0], ys[1]], [xs[1], ys[0]]] : [];
    case "long":
    case "short":
      return ok ? [[xs[0], ys[0]], [xs[0], ys[1]], [xs[0], ys[2]], [xs[1], ys[0]]] : [];
    case "channel": {
      if (!ok || P.length < 3) return ok ? P.map((p) => p as [number, number]) : [];
      const off = d.pts[2].p - lineAt(d.pts[0], d.pts[1], d.pts[2].t);
      const ya = v.Y(d.pts[0].p + off), yb = v.Y(d.pts[1].p + off);
      if (ya === null || yb === null) return [[xs[0], ys[0]], [xs[1], ys[1]]];
      return [[xs[0], ys[0]], [xs[1], ys[1]], [(xs[0] + xs[1]) / 2, (ya + yb) / 2]];
    }
    case "brush":
      return [];
    default:
      return ok ? P.map((p) => p as [number, number]) : [];
  }
}

const lineAt = (a: Pt, b: Pt, t: number) => (b.t === a.t ? a.p : a.p + ((b.p - a.p) * (t - a.t)) / (b.t - a.t));

/** Move one handle of a drawing to a new chart point. Returns a new drawing. */
export function applyHandle(d: Drawing, h: number, pt: Pt): Drawing {
  const pts = d.pts.map((p) => ({ ...p }));
  switch (d.t) {
    case "hline":
      pts[0].p = pt.p;
      break;
    case "vline":
      pts[0].t = pt.t;
      break;
    case "rect":
    case "ellipse":
    case "measure":
    case "prange":
    case "drange":
      if (h === 0) pts[0] = pt;
      else if (h === 1) pts[1] = pt;
      else if (h === 2) {
        pts[0].t = pt.t;
        pts[1].p = pt.p;
      } else {
        pts[1].t = pt.t;
        pts[0].p = pt.p;
      }
      break;
    case "long":
    case "short":
      if (h === 0) {
        const dt = pt.t - pts[0].t;
        pts[0] = pt;
        // keep the box width when the entry moves sideways
        pts[1].t += dt;
        pts[2].t += dt;
      } else if (h === 1) pts[1].p = pt.p;
      else if (h === 2) pts[2].p = pt.p;
      else {
        pts[1].t = Math.max(pt.t, pts[0].t);
        pts[2].t = pts[1].t;
      }
      break;
    case "channel":
      if (h === 2) {
        pts[2] = pt;
        break;
      }
      pts[h] = pt;
      break;
    default:
      if (pts[h]) pts[h] = pt;
  }
  return { ...d, pts };
}

/** The extra points a tool needs once the user has placed `placed` points (used for 3-point tools and position boxes). */
export function finishPts(t: ToolId, pts: Pt[]): Pt[] {
  if ((t === "long" || t === "short") && pts.length === 2) {
    const up = t === "long" ? 1 : -1;
    const e = pts[0].p;
    // the drag sets the box width; risk is the vertical distance, or 1% if the drag was flat
    let r = Math.abs(pts[1].p - e);
    if (r < e * 0.0015) r = e * 0.01;
    const end = Math.max(pts[1].t, pts[0].t);
    return [pts[0], { t: end, p: e - up * r }, { t: end, p: e + up * 2 * r }];
  }
  return pts;
}

export function shapeSvg(d: Drawing, selected: boolean, v: View, draft = false): string {
  const { X, Y, W, H } = v;
  if (!d.pts.length) return "";
  const a = d.pts[0];
  const xa = X(a.t), ya = Y(a.p);
  const b = d.pts[1];
  const xb = b ? X(b.t) : null, yb = b ? Y(b.p) : null;
  const c = d.c;
  const sw = (d.w ?? 1.5) + (selected ? 0.6 : 0);
  const ds = dashOf(d.s);
  const L = (x1: number, y1: number, x2: number, y2: number, extra = "") => `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${c}" stroke-width="${sw}"${ds}${extra}/>`;
  const HL = (x1: number, y1: number, x2: number, y2: number) => `<line class="hit" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="transparent" stroke-width="14"/>`;
  let o = "";
  let hit = "";
  const two = xa !== null && ya !== null && xb !== null && yb !== null;

  switch (d.t) {
    case "trend":
    case "arrow":
      if (!two) return "";
      o = L(xa, ya, xb, yb);
      if (d.t === "arrow") {
        const ang = Math.atan2(yb - ya, xb - xa), s = 11;
        o += `<path d="M${xb} ${yb}L${xb - s * Math.cos(ang - 0.45)} ${yb - s * Math.sin(ang - 0.45)}L${xb - s * Math.cos(ang + 0.45)} ${yb - s * Math.sin(ang + 0.45)}Z" fill="${c}"/>`;
      }
      hit = HL(xa, ya, xb, yb);
      break;
    case "ray":
    case "extended": {
      if (!two) return "";
      const k = xb === xa ? 0 : (yb - ya) / (xb - xa);
      const vert = xb === xa;
      const dir = xb >= xa ? 1 : -1;
      const x2 = vert ? xa : dir > 0 ? W : 0, y2 = vert ? (yb > ya ? H : 0) : ya + k * (x2 - xa);
      let x1 = xa, y1 = ya;
      if (d.t === "extended") {
        x1 = vert ? xa : dir > 0 ? 0 : W;
        y1 = vert ? (yb > ya ? 0 : H) : ya + k * (x1 - xa);
      }
      o = L(x1, y1, x2, y2);
      hit = HL(x1, y1, x2, y2);
      break;
    }
    case "hline":
    case "hray": {
      if (ya === null) return "";
      const x1 = d.t === "hray" ? (xa ?? 0) : 0;
      o = L(x1, ya, W, ya);
      const lab = fmt(a.p);
      const lw = lab.length * 7 + 12;
      o += `<rect x="${W - lw - 62}" y="${ya - 10}" width="${lw}" height="20" rx="4" fill="${c}"/>${txt(W - lw - 56, ya + 4, lab, "#0A0B10", ' font-weight="600"')}`;
      hit = HL(x1, ya, W, ya);
      break;
    }
    case "vline":
      if (xa === null) return "";
      o = L(xa, 0, xa, H);
      hit = HL(xa, 0, xa, H);
      break;
    case "cross":
      if (xa === null || ya === null) return "";
      o = L(0, ya, W, ya) + L(xa, 0, xa, H);
      hit = HL(0, ya, W, ya) + HL(xa, 0, xa, H);
      break;
    case "channel": {
      if (!two) return "";
      o = L(xa, ya, xb, yb);
      hit = HL(xa, ya, xb, yb);
      if (d.pts[2]) {
        const off = d.pts[2].p - lineAt(a, b, d.pts[2].t);
        const y1 = Y(a.p + off), y2 = Y(b.p + off), m1 = Y(a.p + off / 2), m2 = Y(b.p + off / 2);
        if (y1 !== null && y2 !== null && m1 !== null && m2 !== null) {
          o = `<path d="M${xa} ${ya}L${xb} ${yb}L${xb} ${y2}L${xa} ${y1}Z" fill="${c}" fill-opacity=".09"/>` + o + L(xa, y1, xb, y2) + `<line x1="${xa}" y1="${m1}" x2="${xb}" y2="${m2}" stroke="${c}" stroke-opacity=".55" stroke-dasharray="4 4"/>`;
          hit = `<path class="hitf" d="M${xa} ${ya}L${xb} ${yb}L${xb} ${y2}L${xa} ${y1}Z" fill="transparent"/>` + HL(xa, y1, xb, y2) + hit;
        }
      }
      break;
    }
    case "rect":
    case "ellipse": {
      if (!two) return "";
      const x = Math.min(xa, xb), y = Math.min(ya, yb), w = Math.abs(xb - xa), h = Math.abs(yb - ya);
      o =
        d.t === "rect"
          ? `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${c}" fill-opacity=".13" stroke="${c}" stroke-width="${sw}"${ds}/>`
          : `<ellipse cx="${x + w / 2}" cy="${y + h / 2}" rx="${w / 2}" ry="${h / 2}" fill="${c}" fill-opacity=".13" stroke="${c}" stroke-width="${sw}"${ds}/>`;
      hit = `<rect class="hitf" x="${x}" y="${y}" width="${w}" height="${h}" fill="transparent"/>`;
      break;
    }
    case "triangle": {
      if (!two) return "";
      const p3 = d.pts[2] ? [X(d.pts[2].t), Y(d.pts[2].p)] : [xb, yb];
      if (p3[0] === null || p3[1] === null) return "";
      const path = `M${xa} ${ya}L${xb} ${yb}L${p3[0]} ${p3[1]}Z`;
      o = `<path d="${path}" fill="${c}" fill-opacity=".13" stroke="${c}" stroke-width="${sw}"${ds} stroke-linejoin="round"/>`;
      hit = `<path class="hitf" d="${path}" fill="transparent"/>`;
      break;
    }
    case "brush": {
      const pts = d.pts.map((p) => [X(p.t), Y(p.p)]).filter((p) => p[0] !== null && p[1] !== null) as number[][];
      if (pts.length < 2) return "";
      const path = pts.map((p, i) => `${i ? "L" : "M"}${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join("");
      o = `<path d="${path}" fill="none" stroke="${c}" stroke-width="${sw + 0.5}" stroke-linecap="round" stroke-linejoin="round"/>`;
      hit = `<path class="hit" d="${path}" fill="none" stroke="transparent" stroke-width="14"/>`;
      break;
    }
    case "fib": {
      if (!two) return "";
      const x1 = Math.min(xa, xb), x2 = Math.max(xa, xb);
      FIB.forEach((f, j) => {
        const pr = b.p - (b.p - a.p) * f;
        const y = Y(pr);
        if (y === null) return;
        if (j < FIB.length - 1) {
          const y2 = Y(b.p - (b.p - a.p) * FIB[j + 1]);
          if (y2 !== null) o += `<rect x="${x1}" y="${Math.min(y, y2)}" width="${x2 - x1}" height="${Math.abs(y2 - y)}" fill="${FIB_COL[j + 1]}" fill-opacity=".08"/>`;
        }
        o += `<line x1="${x1}" y1="${y}" x2="${x2}" y2="${y}" stroke="${FIB_COL[j]}" stroke-width="1.2"/>` + txt(x1 + 4, y - 4, `${f} (${fmt(pr)})`, FIB_COL[j]);
      });
      o += `<line x1="${xa}" y1="${ya}" x2="${xb}" y2="${yb}" stroke="${c}" stroke-dasharray="4 4" stroke-opacity=".7"/>`;
      hit = `<rect class="hitf" x="${x1}" y="${Math.min(ya, yb)}" width="${x2 - x1}" height="${Math.abs(yb - ya)}" fill="transparent"/>`;
      break;
    }
    case "fibext": {
      if (!two) return "";
      o = `<line x1="${xa}" y1="${ya}" x2="${xb}" y2="${yb}" stroke="${c}" stroke-dasharray="4 4" stroke-opacity=".8"/>`;
      hit = HL(xa, ya, xb, yb);
      const p3 = d.pts[2];
      if (p3) {
        const x3 = X(p3.t), y3 = Y(p3.p);
        if (x3 !== null && y3 !== null) {
          o += `<line x1="${xb}" y1="${yb}" x2="${x3}" y2="${y3}" stroke="${c}" stroke-dasharray="4 4" stroke-opacity=".8"/>`;
          const move = b.p - a.p;
          const xe = Math.max(x3, xb) + 160;
          FIBX.forEach((f, j) => {
            const pr = p3.p + move * f;
            const y = Y(pr);
            if (y === null) return;
            const col = FIB_COL[j % FIB_COL.length];
            o += `<line x1="${x3}" y1="${y}" x2="${xe}" y2="${y}" stroke="${col}" stroke-width="1.2"/>` + txt(x3 + 4, y - 4, `${f} (${fmt(pr)})`, col);
          });
          hit += HL(xb, yb, x3, y3);
        }
      }
      break;
    }
    case "long":
    case "short": {
      if (!two || d.pts.length < 3) return "";
      const up = d.t === "long" ? 1 : -1;
      const e = a.p, st = d.pts[1].p, tg = d.pts[2].p;
      const ys = Y(st), yt = Y(tg);
      if (ys === null || yt === null) return "";
      const x1 = Math.min(xa, xb), w = Math.max(Math.abs(xb - xa), 40);
      const rr = Math.abs(tg - e) / (Math.abs(e - st) || 1);
      o =
        `<rect x="${x1}" y="${Math.min(ya, ys)}" width="${w}" height="${Math.abs(ys - ya)}" fill="#FF5C72" fill-opacity=".2"/>` +
        `<rect x="${x1}" y="${Math.min(ya, yt)}" width="${w}" height="${Math.abs(yt - ya)}" fill="#2ED6A0" fill-opacity=".18"/>` +
        `<line x1="${x1}" x2="${x1 + w}" y1="${ya}" y2="${ya}" stroke="#F4F1EA" stroke-width="${selected ? 2 : 1.4}"/>` +
        pill(x1 + w / 2, yt + (up > 0 ? -16 : 16), `Target ${fmt(tg)} (${pctStr(e, tg)})`, "#2ED6A0") +
        pill(x1 + w / 2, ys + (up > 0 ? 16 : -16), `Stop ${fmt(st)} (${pctStr(e, st)})`, "#FF5C72") +
        (selected || draft ? pill(x1 + w / 2, ya + (up > 0 ? 16 : -16), `${up > 0 ? "Long" : "Short"} ${fmt(e)} · R:R ${rr.toFixed(2)}`, "#E7C26B") : "");
      hit = `<rect class="hitf" x="${x1}" y="${Math.min(ys, yt)}" width="${w}" height="${Math.abs(yt - ys)}" fill="transparent"/>`;
      break;
    }
    case "prange":
    case "drange":
    case "measure": {
      if (!two) return "";
      const x = Math.min(xa, xb), y = Math.min(ya, yb), w = Math.abs(xb - xa), h = Math.abs(yb - ya);
      const upMove = b.p >= a.p;
      const col = d.t === "measure" ? (upMove ? "#2ED6A0" : "#FF5C72") : c;
      const bars = Math.round((b.t - a.t) / v.tfMs);
      o = `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${col}" fill-opacity=".14"/>`;
      if (d.t !== "drange") o += `<line x1="${x + w / 2}" y1="${ya}" x2="${x + w / 2}" y2="${yb}" stroke="${col}" stroke-width="1.4" marker-end="url(#mk)"/>`;
      if (d.t !== "prange") o += `<line x1="${xa}" y1="${y + h / 2}" x2="${xb}" y2="${y + h / 2}" stroke="${col}" stroke-width="1.4"/>`;
      const parts: string[] = [];
      if (d.t !== "drange") parts.push(`${upMove ? "+" : "−"}${fmt(Math.abs(b.p - a.p))} (${pctStr(a.p, b.p)})`);
      if (d.t !== "prange") parts.push(`${bars} bars, ${span(b.t - a.t)}`);
      const s = parts.join(" · ");
      o += pill(x + w / 2, (upMove ? y : y + h) + (upMove ? -16 : 16), s, col);
      hit = `<rect class="hitf" x="${x}" y="${y}" width="${w}" height="${h}" fill="transparent"/>`;
      break;
    }
    case "text": {
      if (xa === null || ya === null) return "";
      const t = d.txt ?? "";
      const fs = 13 + (d.w ?? 1.5) * 2;
      const w = t.length * fs * 0.56 + 12;
      if (selected) o += `<rect x="${xa - 6}" y="${ya - fs - 2}" width="${w}" height="${fs + 10}" rx="4" fill="none" stroke="${c}" stroke-dasharray="3 3" stroke-opacity=".7"/>`;
      o += `<text x="${xa}" y="${ya}" fill="${c}" font-size="${fs}" font-family="Inter, sans-serif" font-weight="600">${esc(t)}</text>`;
      hit = `<rect class="hitf" x="${xa - 6}" y="${ya - fs - 2}" width="${w}" height="${fs + 10}" fill="transparent"/>`;
      break;
    }
    case "callout": {
      if (!two) return "";
      const t = d.txt ?? "Note";
      const w = t.length * 7.4 + 22, h = 30;
      const bx = xb - w / 2, by = yb - h / 2;
      o = `<line x1="${xa}" y1="${ya}" x2="${xb}" y2="${yb}" stroke="${c}" stroke-width="1.4"/><circle cx="${xa}" cy="${ya}" r="3" fill="${c}"/><rect x="${bx}" y="${by}" width="${w}" height="${h}" rx="7" fill="#11141E" stroke="${c}" stroke-width="${sw}"/><text x="${xb}" y="${yb + 4.5}" text-anchor="middle" fill="#F4F1EA" font-size="13" font-family="Inter, sans-serif">${esc(t)}</text>`;
      hit = `<rect class="hitf" x="${bx}" y="${by}" width="${w}" height="${h}" fill="transparent"/>` + HL(xa, ya, xb, yb);
      break;
    }
    case "arrowup":
    case "arrowdown": {
      if (xa === null || ya === null) return "";
      const dn = d.t === "arrowdown";
      const col = d.c === COLORS[0] ? (dn ? "#FF5C72" : "#2ED6A0") : d.c;
      const s = 9 + (d.w ?? 1.5) * 2;
      const tip = ya, base = dn ? ya - s * 2 : ya + s * 2;
      o = `<path d="M${xa} ${tip}L${xa + s} ${dn ? tip - s : tip + s}H${xa + s / 2.4}V${base}H${xa - s / 2.4}V${dn ? tip - s : tip + s}H${xa - s}Z" fill="${col}"/>`;
      if (d.txt) o += `<text x="${xa}" y="${dn ? base - 6 : base + 15}" text-anchor="middle" fill="${col}" font-size="12" font-family="Inter, sans-serif" font-weight="600">${esc(d.txt)}</text>`;
      hit = `<rect class="hitf" x="${xa - s}" y="${Math.min(tip, base)}" width="${s * 2}" height="${s * 2}" fill="transparent"/>`;
      break;
    }
    case "zoom": {
      if (!two) return "";
      return `<rect x="${Math.min(xa, xb)}" y="${Math.min(ya, yb)}" width="${Math.abs(xb - xa)}" height="${Math.abs(yb - ya)}" fill="rgba(231,194,107,.08)" stroke="#E7C26B" stroke-dasharray="4 3"/>`;
    }
    default:
      return "";
  }
  let hd = "";
  if ((selected || draft) && d.t !== "brush")
    hd = handles(d, v)
      .map(([x, y], i) => `<circle class="hd" data-h="${i}" cx="${x}" cy="${y}" r="5.5" fill="#06070C" stroke="${d.locked ? "#8E95A8" : c}" stroke-width="1.8"/>`)
      .join("");
  return `<g data-id="${d.id}"${draft ? ' style="pointer-events:none"' : ""}>${o}${hit}${hd}</g>`;
}

export const SVG_DEFS = `<defs><marker id="mk" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="currentColor"/></marker></defs>`;
