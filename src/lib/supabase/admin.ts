import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { cleanKey, cleanUrl } from "./env";

/** Server-only client with full access. Uses SUPABASE_SERVICE_ROLE_KEY, which must never reach the browser. */
export function adminClient(): SupabaseClient | null {
  const url = cleanUrl(process.env.NEXT_PUBLIC_SUPABASE_URL);
  const key = cleanKey(process.env.SUPABASE_SERVICE_ROLE_KEY);
  if (!url || !key) return null;
  try {
    return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  } catch {
    return null;
  }
}

/** Checks a signed-in user's access token and returns their profile. */
export async function userFromRequest(req: Request) {
  const admin = adminClient();
  const token = req.headers.get("authorization")?.replace(/^Bearer /, "");
  if (!admin || !token) return null;
  const { data } = await admin.auth.getUser(token);
  if (!data.user) return null;
  const { data: profile } = await admin.from("profiles").select("*").eq("id", data.user.id).single();
  return profile as { id: string; role: string; name: string; email: string } | null;
}
