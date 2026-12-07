// Reads the Supabase settings safely: trims spaces, fixes common copy-paste slips,
// and treats anything that still is not a valid URL as "not set up" instead of crashing.

export function cleanUrl(raw: string | undefined): string | null {
  let v = (raw ?? "").trim().replace(/^["']|["']$/g, "").trim();
  if (!v) return null;
  if (!/^https?:\/\//i.test(v) && /\.supabase\.(co|in)/i.test(v)) v = `https://${v}`;
  try {
    const u = new URL(v);
    if (u.protocol !== "https:" && u.protocol !== "http:") return null;
    return u.origin; // drops pasted extras like /rest/v1/
  } catch {
    return null;
  }
}

export const cleanKey = (raw: string | undefined): string | null => {
  const v = (raw ?? "").trim().replace(/^["']|["']$/g, "").trim();
  return v || null;
};

/** Explains a bad setting, for the owner (never shows the values). */
export function supabaseProblem(rawUrl: string | undefined, rawKey: string | undefined): string | null {
  if (!(rawUrl ?? "").trim() && !(rawKey ?? "").trim()) return null;
  if (!cleanUrl(rawUrl)) return "NEXT_PUBLIC_SUPABASE_URL is not a web address. It should look like https://abcd.supabase.co (Supabase → Project Settings → Data API → Project URL).";
  if (!cleanKey(rawKey)) return "NEXT_PUBLIC_SUPABASE_ANON_KEY is empty. Paste the Publishable key from Supabase → Project Settings → API Keys.";
  return null;
}
