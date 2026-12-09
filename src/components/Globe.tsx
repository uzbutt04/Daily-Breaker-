"use client";
// Rotating dotted globe with gold arcs and orbit rings (ported from the approved demo).
import { useEffect, useRef } from "react";
import { MASK } from "./globeMask";

const D2R = Math.PI / 180;
type V3 = [number, number, number];
const vec = (lat: number, lon: number): V3 => {
  const a = lat * D2R;
  const b = lon * D2R;
  return [Math.cos(a) * Math.cos(b), Math.cos(a) * Math.sin(b), Math.sin(a)];
};

const CITY: Record<string, [number, number]> = {
  Sydney: [-33.87, 151.21], Melbourne: [-37.81, 144.96], Perth: [-31.95, 115.86], Brisbane: [-27.47, 153.03], Auckland: [-36.85, 174.76],
  Singapore: [1.35, 103.82], Bangkok: [13.75, 100.5], Manila: [14.6, 120.98], Mumbai: [19.08, 72.88], Dubai: [25.2, 55.27], Riyadh: [24.71, 46.68],
  Doha: [25.29, 51.53], London: [51.5, -0.12], Dublin: [53.35, -6.26], Frankfurt: [50.11, 8.68], Amsterdam: [52.37, 4.9], "New York": [40.71, -74],
  Toronto: [43.65, -79.38], "Los Angeles": [34.05, -118.24], Tokyo: [35.68, 139.69], Lagos: [6.52, 3.38], "São Paulo": [-23.55, -46.63],
};
const LABELS = ["Sydney", "Perth", "Singapore", "Dubai", "London", "New York", "Tokyo", "Mumbai", "Auckland", "Frankfurt", "São Paulo", "Lagos", "Toronto", "Manila"];
const PAIRS: [string, string][] = [
  ["Sydney", "London"], ["Sydney", "Singapore"], ["Sydney", "Dubai"], ["London", "New York"], ["Dubai", "Mumbai"], ["Singapore", "Tokyo"], ["Frankfurt", "Dubai"],
  ["New York", "São Paulo"], ["London", "Lagos"], ["Toronto", "London"], ["Auckland", "Sydney"], ["Perth", "Singapore"], ["Manila", "Sydney"], ["Los Angeles", "Tokyo"],
  ["Melbourne", "Bangkok"], ["Riyadh", "London"], ["Brisbane", "Los Angeles"],
];

function build() {
  const gpts: V3[] = [];
  const bin = atob(MASK);
  const GW = 240;
  const GH = 120;
  const ST = 1.5;
  for (let i = 0; i < GH; i++) {
    const lat = 90 - ST / 2 - i * ST;
    const cl = Math.cos(lat * D2R);
    const step = Math.max(1, Math.round(1 / Math.max(cl, 0.2)));
    for (let j = 0; j < GW; j += step) {
      const k = i * GW + j;
      if ((bin.charCodeAt(k >> 3) >> (k & 7)) & 1) gpts.push(vec(lat, -180 + ST / 2 + j * ST));
    }
  }
  const cityV: Record<string, V3> = {};
  for (const k in CITY) cityV[k] = vec(...CITY[k]);
  const arcs = PAIRS.map(([a, b], i) => {
    const A = cityV[a];
    const B = cityV[b];
    const w = Math.acos(Math.max(-1, Math.min(1, A[0] * B[0] + A[1] * B[1] + A[2] * B[2])));
    const h = 0.06 + (0.22 * w) / Math.PI;
    const pts: V3[] = [];
    for (let t = 0; t <= 1.0001; t += 1 / 56) {
      const s = Math.sin(w);
      const k1 = Math.sin((1 - t) * w) / s;
      const k2 = Math.sin(t * w) / s;
      const alt = 1 + h * Math.sin(Math.PI * t);
      pts.push([(A[0] * k1 + B[0] * k2) * alt, (A[1] * k1 + B[1] * k2) * alt, (A[2] * k1 + B[2] * k2) * alt]);
    }
    return { pts, ph: (i * 0.137) % 1, sp: 3200 + (i % 5) * 500 };
  });
  return { gpts, cityV, arcs };
}

export default function Globe({ total, label }: { total: number; label: string }) {
  const cvRef = useRef<HTMLCanvasElement>(null);
  const numRef = useRef<HTMLElement>(null);
  const targetRef = useRef(total);
  targetRef.current = total;

  useEffect(() => {
    const cv = cvRef.current!;
    const g = cv.getContext("2d")!;
    const { gpts, cityV, arcs } = build();
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    let W = 0;
    let H = 0;
    let dpr = 1;
    let lam = 118 * D2R;
    let phi = -8 * D2R;
    let drag: { x: number; y: number } | null = null;
    let lastT = performance.now();
    let shown = 0;
    let raf = 0;
    const size = () => {
      dpr = Math.min(2, window.devicePixelRatio || 1);
      W = cv.clientWidth * dpr;
      H = cv.clientHeight * dpr;
      cv.width = W;
      cv.height = H;
    };
    const ro = new ResizeObserver(size);
    ro.observe(cv);
    const P = (v: V3, R: number, cx: number, cy: number) => {
      const cL = Math.cos(lam), sL = Math.sin(lam), cP = Math.cos(phi), sP = Math.sin(phi);
      const x1 = v[0] * cL + v[1] * sL, y1 = -v[0] * sL + v[1] * cL, z1 = v[2];
      const d = x1 * cP + z1 * sP, sy = z1 * cP - x1 * sP;
      return [cx + R * y1, cy - R * sy, d, y1 * y1 + sy * sy];
    };
    const down = (e: PointerEvent) => {
      drag = { x: e.clientX, y: e.clientY };
      cv.setPointerCapture(e.pointerId);
    };
    const move = (e: PointerEvent) => {
      if (!drag) return;
      lam -= (e.clientX - drag.x) * 0.006;
      phi = Math.max(-0.9, Math.min(0.9, phi + (e.clientY - drag.y) * 0.004));
      drag = { x: e.clientX, y: e.clientY };
    };
    const end = () => (drag = null);
    cv.addEventListener("pointerdown", down);
    cv.addEventListener("pointermove", move);
    cv.addEventListener("pointerup", end);
    cv.addEventListener("pointercancel", end);

    // two tilted orbit rings with travelling "satellites"; back half drawn behind the globe, front half over it
    const ring = (t: number, R: number, cx: number, cy: number, front: boolean) => {
      const rings = [
        { r: 1.32, tilt: -0.32, flat: 0.26, sp: 9000, col: "231,194,107" },
        { r: 1.5, tilt: 0.22, flat: 0.18, sp: 14000, col: "140,123,255" },
      ];
      for (const o of rings) {
        const ct = Math.cos(o.tilt), st = Math.sin(o.tilt);
        const pt = (a: number) => {
          const x = Math.cos(a) * R * o.r, y = Math.sin(a) * R * o.r * o.flat;
          return [cx + x * ct - y * st, cy + x * st + y * ct];
        };
        g.lineWidth = 1 * dpr;
        g.beginPath();
        const a0 = front ? 0 : Math.PI;
        for (let i = 0; i <= 60; i++) {
          const p = pt(a0 + (i / 60) * Math.PI);
          if (i) g.lineTo(p[0], p[1]);
          else g.moveTo(p[0], p[1]);
        }
        g.strokeStyle = `rgba(${o.col},${front ? 0.42 : 0.16})`;
        g.stroke();
        for (let k = 0; k < 2; k++) {
          const a = ((still ? 0.3 : t / o.sp) * Math.PI * 2 + k * Math.PI) % (Math.PI * 2);
          if (a < Math.PI !== front) continue;
          const p = pt(a);
          const sg = g.createRadialGradient(p[0], p[1], 0, p[0], p[1], 9 * dpr);
          sg.addColorStop(0, "rgba(255,248,230,1)");
          sg.addColorStop(0.3, `rgba(${o.col},.8)`);
          sg.addColorStop(1, `rgba(${o.col},0)`);
          g.fillStyle = sg;
          g.beginPath();
          g.arc(p[0], p[1], 9 * dpr, 0, 7);
          g.fill();
        }
      }
    };
    const frame = (t: number) => {
      const dt = Math.min(64, t - lastT);
      lastT = t;
      if (W > 0) {
        if (!drag && !still) lam += dt * 0.00009;
        const R = Math.min(W, H) * 0.34, cx = W / 2, cy = H * 0.47;
        g.clearRect(0, 0, W, H);
        let gr = g.createRadialGradient(cx, cy, R * 0.85, cx, cy, R * 1.42);
        gr.addColorStop(0, "rgba(231,194,107,.26)");
        gr.addColorStop(0.35, "rgba(231,194,107,.08)");
        gr.addColorStop(1, "rgba(231,194,107,0)");
        g.fillStyle = gr;
        g.beginPath();
        g.arc(cx, cy, R * 1.42, 0, 7);
        g.fill();
        // violet atmosphere, offset for depth
        gr = g.createRadialGradient(cx + R * 0.35, cy - R * 0.3, R * 0.6, cx, cy, R * 1.3);
        gr.addColorStop(0, "rgba(140,123,255,.20)");
        gr.addColorStop(1, "rgba(140,123,255,0)");
        g.fillStyle = gr;
        g.beginPath();
        g.arc(cx, cy, R * 1.3, 0, 7);
        g.fill();
        ring(t, R, cx, cy, false);
        gr = g.createRadialGradient(cx - R * 0.35, cy - R * 0.4, R * 0.1, cx, cy, R);
        gr.addColorStop(0, "#1B1E30");
        gr.addColorStop(1, "#06070C");
        g.fillStyle = gr;
        g.beginPath();
        g.arc(cx, cy, R, 0, 7);
        g.fill();
        g.strokeStyle = "rgba(231,194,107,.22)";
        g.lineWidth = 1.2 * dpr;
        g.stroke();
        g.fillStyle = "#E9D3A0";
        const ds = 1.5 * dpr;
        for (const v of gpts) {
          const p = P(v, R, cx, cy);
          if (p[2] <= 0) continue;
          g.globalAlpha = 0.12 + 0.78 * p[2] * p[2];
          const s = ds * (0.6 + 0.6 * p[2]);
          g.fillRect(p[0] - s / 2, p[1] - s / 2, s, s);
        }
        g.globalAlpha = 1;
        for (const a of arcs) {
          const pr = a.pts.map((v) => P(v, R, cx, cy));
          const vis = (p: number[]) => p[2] > 0 || p[3] > 1;
          g.strokeStyle = "rgba(231,194,107,.38)";
          g.lineWidth = 1.1 * dpr;
          g.beginPath();
          let on = false;
          for (const p of pr) {
            if (vis(p)) {
              if (on) g.lineTo(p[0], p[1]);
              else g.moveTo(p[0], p[1]);
              on = true;
            } else on = false;
          }
          g.stroke();
          const head = still ? 0.5 : (t / a.sp + a.ph) % 1;
          const hi = Math.round(head * (pr.length - 1));
          const lo = Math.max(0, hi - 9);
          g.strokeStyle = "rgba(245,218,151,.95)";
          g.lineWidth = 2 * dpr;
          g.beginPath();
          on = false;
          for (let i = lo; i <= hi; i++) {
            const p = pr[i];
            if (vis(p)) {
              if (on) g.lineTo(p[0], p[1]);
              else g.moveTo(p[0], p[1]);
              on = true;
            } else on = false;
          }
          g.stroke();
          const hp = pr[hi];
          if (vis(hp)) {
            g.fillStyle = "#FFF3D6";
            g.beginPath();
            g.arc(hp[0], hp[1], 2.4 * dpr, 0, 7);
            g.fill();
          }
        }
        g.font = `${12 * dpr}px Inter, sans-serif`;
        for (const k in cityV) {
          const p = P(cityV[k], R, cx, cy);
          if (p[2] <= 0.05) continue;
          const pulse = still ? 0.5 : (Math.sin(t / 600 + k.length) + 1) / 2;
          const r = (7 + 6 * pulse) * dpr * p[2];
          const cg = g.createRadialGradient(p[0], p[1], 0, p[0], p[1], r * 2.2);
          cg.addColorStop(0, "rgba(255,255,240,.95)");
          cg.addColorStop(0.25, "rgba(231,194,107,.75)");
          cg.addColorStop(1, "rgba(231,194,107,0)");
          g.fillStyle = cg;
          g.beginPath();
          g.arc(p[0], p[1], r * 2.2, 0, 7);
          g.fill();
          if (LABELS.includes(k) && p[2] > 0.35) {
            g.globalAlpha = Math.min(1, (p[2] - 0.35) * 3);
            g.fillStyle = "#F4F1EA";
            g.fillText(k, p[0] + r * 0.9 + 4 * dpr, p[1] + 4 * dpr);
            g.globalAlpha = 1;
          }
        }
        ring(t, R, cx, cy, true);
        const target = targetRef.current;
        if (shown !== target) {
          shown += Math.sign(target - shown) * Math.max(1, Math.round(Math.abs(target - shown) / 12));
          if (numRef.current) numRef.current.textContent = shown.toLocaleString("en-AU");
        }
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      cv.removeEventListener("pointerdown", down);
      cv.removeEventListener("pointermove", move);
      cv.removeEventListener("pointerup", end);
      cv.removeEventListener("pointercancel", end);
    };
  }, []);

  return (
    <div className="gwrap">
      <canvas ref={cvRef} role="img" aria-label="Rotating globe showing where members are trading" />
      <div className="gnum">
        <b ref={numRef}>0</b>
        <span>{label}</span>
      </div>
    </div>
  );
}
