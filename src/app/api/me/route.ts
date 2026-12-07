import { NextResponse } from "next/server";
import { adminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

const fail = (problem: string, status = 500) => NextResponse.json({ problem }, { status });

function explain(msg: string, code?: string) {
  if (code === "42P01" || code === "PGRST205" || /does not exist|could not find the table/i.test(msg))
    return `The database tables are missing, so supabase/schema.sql has not fully run. Open Supabase → SQL Editor, paste the whole file and press Run (choose "Run this query" if it warns). (${msg})`;
  if (/invalid api key|jwt|apikey/i.test(msg))
    return `Supabase rejected SUPABASE_SERVICE_ROLE_KEY in Vercel. Copy the service_role key again (Supabase → Project Settings → API keys), update it in Vercel, then Redeploy. (${msg})`;
  if (/column/i.test(msg)) return `The profiles table is an older shape. Run supabase/schema.sql again. (${msg})`;
  return msg;
}

/**
 * Makes sure the signed-in user has a profile row and returns it.
 * Covers accounts created before the database schema was run, or while the keys were wrong.
 * If nobody is owner yet, the earliest account becomes the owner.
 * On failure it returns { problem } in plain words so the site can show it.
 */
export async function POST(req: Request) {
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY?.trim())
    return fail("SUPABASE_SERVICE_ROLE_KEY is not set in Vercel (Settings → Environment Variables). Add it, then Redeploy.", 400);
  const admin = adminClient();
  if (!admin) return fail("The Supabase URL or service_role key in Vercel can't be read. Check both, then Redeploy.", 400);
  const token = req.headers.get("authorization")?.replace(/^Bearer /, "").trim();
  if (!token) return fail("Not signed in.", 401);

  const { data: u, error: ue } = await admin.auth.getUser(token);
  if (ue || !u.user) return fail(ue ? explain(ue.message) : "Your sign-in has expired. Sign out and sign in again.", 401);
  const user = u.user;

  const { data: existing, error: e1 } = await admin.from("profiles").select("*").eq("id", user.id).maybeSingle();
  if (e1) return fail(explain(e1.message, e1.code));
  const { count, error: e2 } = await admin.from("profiles").select("id", { count: "exact", head: true }).eq("role", "owner");
  if (e2) return fail(explain(e2.message, e2.code));
  const noOwner = (count ?? 0) === 0;

  if (existing) {
    if (noOwner && existing.role !== "owner") {
      const { data: first } = await admin.from("profiles").select("id").order("created_at", { ascending: true }).limit(1).single();
      if (first?.id === user.id) {
        const { data: promoted, error: e3 } = await admin.from("profiles").update({ role: "owner" }).eq("id", user.id).select("*").single();
        if (e3) return fail(explain(e3.message, e3.code));
        return NextResponse.json({ profile: promoted });
      }
    }
    return NextResponse.json({ profile: existing });
  }

  const meta = (user.user_metadata ?? {}) as { name?: string; country?: string };
  const row = {
    id: user.id,
    email: user.email ?? "",
    name: meta.name || (user.email ?? "Member").split("@")[0],
    country: meta.country || req.headers.get("x-vercel-ip-country") || null,
    role: noOwner ? "owner" : "member",
  };
  const { data: created, error } = await admin.from("profiles").insert(row).select("*").single();
  if (error) return fail(explain(error.message, error.code));
  return NextResponse.json({ profile: created });
}
