// Test mode (before Supabase is connected): signals worked out live from exchange candles.
// Once Supabase is connected the app reads the saved, forward-only signal log instead.
import { NextResponse } from "next/server";
import { cachedScan } from "@/lib/scan";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET() {
  if (process.env.SUPABASE_SERVICE_ROLE_KEY) return NextResponse.json({ useDb: true });
  try {
    const r = await cachedScan();
    return NextResponse.json({ ...r, signals: r.signals.slice(0, 80) }, { headers: { "cache-control": "s-maxage=120, stale-while-revalidate=300" } });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e), signals: [], setups: [] }, { status: 502 });
  }
}
