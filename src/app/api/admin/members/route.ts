// Owner adds a member by hand. Creates the account with a one-time password the owner passes on.
import { NextResponse } from "next/server";
import { adminClient, userFromRequest } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const me = await userFromRequest(req);
  if (me?.role !== "owner") return NextResponse.json({ error: "Owner only" }, { status: 403 });
  const db = adminClient()!;
  const { name, email, plan } = (await req.json()) as { name: string; email: string; plan: string };
  const password = Array.from(crypto.getRandomValues(new Uint8Array(9)), (b) => "abcdefghjkmnpqrstuvwxyz23456789"[b % 31]).join("");
  const { data, error } = await db.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { name } });
  if (error || !data.user) return NextResponse.json({ error: error?.message ?? "Could not create" }, { status: 400 });
  await db.from("profiles").update({ plan, status: "Active", name }).eq("id", data.user.id);
  return NextResponse.json({ ok: true, password });
}

export async function DELETE(req: Request) {
  const me = await userFromRequest(req);
  if (me?.role !== "owner") return NextResponse.json({ error: "Owner only" }, { status: 403 });
  const { id } = (await req.json()) as { id: string };
  if (id === me.id) return NextResponse.json({ error: "You can't remove yourself" }, { status: 400 });
  const { error } = await adminClient()!.auth.admin.deleteUser(id);
  return error ? NextResponse.json({ error: error.message }, { status: 400 }) : NextResponse.json({ ok: true });
}
