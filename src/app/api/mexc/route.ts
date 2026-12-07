import { NextResponse } from "next/server";

// Relay for MEXC futures market data (public, no keys). Browsers can't call MEXC directly (CORS),
// so the chart asks this route. Only candle and ticker paths are allowed. Short CDN caching keeps
// many visitors from hitting MEXC's rate limit.
export const dynamic = "force-dynamic";

const ALLOWED = /^\/api\/v1\/contract\/(kline\/[A-Z0-9]+_USDT\?[a-zA-Z0-9=&]+|ticker)$/;

export async function GET(req: Request) {
  const p = new URL(req.url).searchParams.get("p") ?? "";
  if (!ALLOWED.test(p)) return NextResponse.json({ success: false, message: "path not allowed" }, { status: 400 });
  try {
    const r = await fetch(`https://contract.mexc.com${p}`, { cache: "no-store", headers: { accept: "application/json" } });
    const body = await r.text();
    const live = p.includes("start=") || p.endsWith("ticker");
    return new NextResponse(body, {
      status: r.status,
      headers: { "content-type": "application/json", "cache-control": `public, s-maxage=${live ? 2 : 20}, stale-while-revalidate=30` },
    });
  } catch (e) {
    return NextResponse.json({ success: false, message: String(e) }, { status: 502 });
  }
}
