// Puts a Pine-style script's output on a Lightweight Charts chart: plots, horizontal lines, background.
import type { IChartApi, IPriceLine, ISeriesApi, SeriesType, UTCTimestamp } from "lightweight-charts";
import { LineStyle, LineType } from "lightweight-charts";
import type { RunOut } from "@/lib/pine/run";

export interface Drawn {
  series: ISeriesApi<SeriesType>[];
  lines: { s: ISeriesApi<SeriesType>; l: IPriceLine }[];
}

const STYLE = { solid: LineStyle.Solid, dashed: LineStyle.Dashed, dotted: LineStyle.Dotted };

export function drawPine(ch: IChartApi, out: RunOut, times: UTCTimestamp[], opts: { overlay: boolean; hlineHost?: ISeriesApi<SeriesType> | null; precision?: number }): Drawn {
  const d: Drawn = { series: [], lines: [] };
  const pf = opts.precision !== undefined ? { type: "price" as const, precision: opts.precision, minMove: 1 / 10 ** opts.precision } : undefined;
  if (out.bg) {
    const s = ch.addHistogramSeries({ priceScaleId: "pinebg", lastValueVisible: false, priceLineVisible: false });
    s.priceScale().applyOptions({ scaleMargins: { top: 0, bottom: 0 }, visible: false });
    s.setData(times.map((time, i) => (out.bg![i] ? { time, value: 1, color: out.bg![i]! } : { time })));
    d.series.push(s);
  }
  for (const p of out.plots) {
    if (p.width === 0) continue;
    const base = { lastValueVisible: !opts.overlay, priceLineVisible: false, title: opts.overlay ? "" : p.title, ...(pf ? { priceFormat: pf } : {}) };
    let s: ISeriesApi<SeriesType>;
    if (p.kind === "histogram" || p.kind === "columns") {
      s = ch.addHistogramSeries({ ...base, color: p.color, base: 0 });
    } else if (p.kind === "area") {
      s = ch.addAreaSeries({ ...base, lineColor: p.color, topColor: p.color.replace(/[\d.]+\)$/, ".28)"), bottomColor: p.color.replace(/[\d.]+\)$/, "0)"), lineWidth: Math.max(1, Math.min(4, p.width)) as 1 });
    } else {
      s = ch.addLineSeries({
        ...base,
        color: p.color,
        lineWidth: Math.max(1, Math.min(4, p.width)) as 1,
        lineType: p.kind === "step" ? LineType.WithSteps : LineType.Simple,
        lineVisible: p.kind !== "circles" && p.kind !== "cross",
        pointMarkersVisible: p.kind === "circles" || p.kind === "cross",
        crosshairMarkerVisible: false,
      });
    }
    s.setData(times.map((time, i) => (p.values[i] === null || p.values[i] === undefined ? { time } : { time, value: p.values[i]!, color: p.colors[i] ?? p.color })) as never);
    d.series.push(s);
  }
  const host = opts.hlineHost ?? d.series[d.series.length - 1] ?? null;
  if (host)
    for (const h of out.hlines) {
      const l = host.createPriceLine({ price: h.price, color: h.color, lineStyle: STYLE[h.style], lineWidth: 1, axisLabelVisible: !opts.overlay, title: "" });
      d.lines.push({ s: host, l });
    }
  return d;
}

export function clearPine(ch: IChartApi, d: Drawn | null) {
  if (!d) return;
  for (const x of d.lines)
    try {
      x.s.removePriceLine(x.l);
    } catch {
      /* series already gone */
    }
  for (const s of d.series)
    try {
      ch.removeSeries(s);
    } catch {
      /* already removed */
    }
}
