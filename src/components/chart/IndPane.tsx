"use client";
// A separate pane under the main chart for an indicator that does not sit on the price (RSI, MACD …).
// It follows the main chart's scrolling and zoom.
import { useEffect, useRef } from "react";
import { createChart, CrosshairMode, type IChartApi, type UTCTimestamp } from "lightweight-charts";
import type { RunOut } from "@/lib/pine/run";
import { clearPine, drawPine, type Drawn } from "./pineRender";

export default function IndPane({ out, times, main, children }: { out: RunOut; times: UTCTimestamp[]; main: IChartApi | null; children?: React.ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const ch = useRef<IChartApi | null>(null);
  const drawn = useRef<Drawn | null>(null);

  useEffect(() => {
    const c = createChart(box.current!, {
      autoSize: true,
      layout: { background: { color: "#07080E" }, textColor: "#8E95A8", fontFamily: "Inter, sans-serif", fontSize: 11, attributionLogo: false },
      grid: { vertLines: { color: "#11141E" }, horzLines: { color: "#11141E" } },
      crosshair: { mode: CrosshairMode.Normal, vertLine: { color: "#5C4A22", labelVisible: false }, horzLine: { color: "#5C4A22", labelBackgroundColor: "#3A3020" } },
      rightPriceScale: { borderColor: "#222737", minimumWidth: 78, scaleMargins: { top: 0.12, bottom: 0.08 } },
      timeScale: { visible: false, rightOffset: 8 },
      handleScale: { mouseWheel: true, pinch: true, axisPressedMouseMove: { time: false, price: true } },
    });
    ch.current = c;
    return () => {
      c.remove();
      ch.current = null;
    };
  }, []);

  // keep in step with the main chart
  useEffect(() => {
    const c = ch.current;
    if (!c || !main) return;
    let lock = false;
    const fromMain = (r: { from: number; to: number } | null) => {
      if (!r || lock) return;
      lock = true;
      c.timeScale().setVisibleLogicalRange(r);
      lock = false;
    };
    const fromPane = (r: { from: number; to: number } | null) => {
      if (!r || lock) return;
      lock = true;
      main.timeScale().setVisibleLogicalRange(r);
      lock = false;
    };
    main.timeScale().subscribeVisibleLogicalRangeChange(fromMain);
    c.timeScale().subscribeVisibleLogicalRangeChange(fromPane);
    fromMain(main.timeScale().getVisibleLogicalRange());
    return () => {
      main.timeScale().unsubscribeVisibleLogicalRangeChange(fromMain);
      c.timeScale().unsubscribeVisibleLogicalRangeChange(fromPane);
    };
  }, [main]);

  useEffect(() => {
    const c = ch.current;
    if (!c) return;
    clearPine(c, drawn.current);
    drawn.current = drawPine(c, out, times, { overlay: false });
    const r = main?.timeScale().getVisibleLogicalRange();
    if (r) c.timeScale().setVisibleLogicalRange(r);
  }, [out, times, main]);

  return (
    <div className="ipane">
      <div ref={box} className="ipane-c" />
      <div className="ipane-l">{children}</div>
    </div>
  );
}
