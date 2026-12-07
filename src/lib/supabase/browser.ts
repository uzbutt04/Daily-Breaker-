"use client";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { cleanKey, cleanUrl, supabaseProblem } from "./env";

// NEXT_PUBLIC_ values must be read with their full names so Next.js can put them into the browser code
const rawUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const rawAnon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const url = cleanUrl(rawUrl);
const anon = cleanKey(rawAnon);

/** true once valid Supabase keys are added in Vercel */
export const supabaseReady = !!(url && anon);

/** set when keys were added but one looks wrong */
export const supabaseSetupProblem = supabaseProblem(rawUrl, rawAnon);

let client: SupabaseClient | null = null;

export function sb(): SupabaseClient | null {
  // never create the client while Next.js pre-builds pages on the server
  if (!supabaseReady || typeof window === "undefined") return null;
  try {
    client ??= createClient(url!, anon!, { auth: { persistSession: true, autoRefreshToken: true } });
  } catch {
    return null;
  }
  return client;
}
