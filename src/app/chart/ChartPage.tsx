"use client";
import dynamic from "next/dynamic";

const ChartTerminal = dynamic(() => import("@/components/chart/ChartTerminal"), {
  ssr: false,
  loading: () => <div className="cmsg" style={{ position: "relative", height: 400 }}>Loading chart…</div>,
});

export default function ChartPage({ sym, mode }: { sym?: string; mode?: string }) {
  return <ChartTerminal initialSym={sym?.toUpperCase()} initialMode={mode} />;
}
