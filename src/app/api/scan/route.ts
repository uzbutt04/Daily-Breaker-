// Runs the strategy on live candles and saves new signals. Called every few minutes by a free cron service
// (see SETUP.md) with ?key=<CRON_SECRET>, and once a day by Vercel's own cron as a backup.
import { NextResponse } from "next/server";
import { syncScan } from "@/lib/sync";
import { userFromRequest } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(req: Request) {
  const url = new URL(req.url);
  const secret = process.env.CRON_SECRET?.trim();
  const auth = req.headers.get("authorization");
  const okKey = !!secret && (url.searchParams.get("key")?.trim() === secret || auth === `Bearer ${secret}`);
  let okOwner = false;
  if (!okKey) okOwner = (await userFromRequest(req))?.role === "owner";
  if (!okKey && !okOwner) return NextResponse.json({ error: "Not allowed. Add ?key=YOUR_CRON_SECRET" }, { status: 401 });
  try {
    const res = await syncScan();
    return NextResponse.json({ ok: true, ...res });
  } catch (e) {
    return NextResponse.json({ ok: false, error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}
