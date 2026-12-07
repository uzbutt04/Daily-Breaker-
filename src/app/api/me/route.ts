import { NextResponse } from "next/server";
import { adminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

/**
 * Makes sure the signed-in user has a profile row and returns it.
 * Covers accounts created before the database schema was run, or while the keys were wrong.
 * The first account (when no owner exists yet) becomes the owner.
 */
export async function POST(req: Request) {
  const admin = adminClient();
  const token = req.headers.get("authorization")?.replace(/^Bearer /, "").trim();
  if (!admin || !token) return NextResponse.json({ error: "not configured" }, { status: 400 });
  const { data: u } = await admin.auth.getUser(token);
  const user = u.user;
  if (!user) return NextResponse.json({ error: "not signed in" }, { status: 401 });

  const { data: existing } = await admin.from("profiles").select("*").eq("id", user.id).maybeSingle();
  const { count } = await admin.from("profiles").select("id", { count: "exact", head: true }).eq("role", "owner");
  const noOwner = (count ?? 0) === 0;
  if (existing) {
    if (noOwner && existing.role !== "owner") {
      // nobody is owner yet: the earliest account takes it
      const { data: first } = await admin.from("profiles").select("id").order("created_at", { ascending: true }).limit(1).single();
      if (first?.id === user.id) {
        const { data: promoted } = await admin.from("profiles").update({ role: "owner" }).eq("id", user.id).select("*").single();
        return NextResponse.json({ profile: promoted ?? existing });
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
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ profile: created });
}
