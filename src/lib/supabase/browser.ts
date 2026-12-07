"use client";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

/** true once the Supabase keys are added in Vercel */
export const supabaseReady = !!(url && anon);

let client: SupabaseClient | null = null;

export function sb(): SupabaseClient | null {
  if (!supabaseReady) return null;
  client ??= createClient(url!, anon!, { auth: { persistSession: true, autoRefreshToken: true } });
  return client;
}
