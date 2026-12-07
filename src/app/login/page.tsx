"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { sb, supabaseReady } from "@/lib/supabase/browser";
import { useApp } from "@/components/AppProvider";

export default function Login() {
  const router = useRouter();
  const { toast } = useApp();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [mode, setMode] = useState<"in" | "reset">("in");

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const c = sb();
    if (!c) return;
    const f = new FormData(e.currentTarget);
    const email = String(f.get("e"));
    setBusy(true);
    setMsg(null);
    if (mode === "reset") {
      const { error } = await c.auth.resetPasswordForEmail(email, { redirectTo: `${location.origin}/login` });
      setBusy(false);
      setMsg(error ? error.message : "If that email has an account, a reset link is on its way.");
      return;
    }
    const { error } = await c.auth.signInWithPassword({ email, password: String(f.get("p")) });
    setBusy(false);
    if (error) return setMsg(error.message);
    toast("Signed in");
    router.push("/chart");
  }

  if (!supabaseReady)
    return (
      <div className="panel auth">
        <h1 style={{ fontSize: 34 }}>Sign in</h1>
        <p className="mut">Accounts switch on once Supabase is connected (see SETUP.md). Until then the whole site is open in test mode.</p>
        <Link className="btn gold" href="/chart">Open the live chart</Link>
      </div>
    );

  return (
    <form className="panel auth" onSubmit={submit}>
      <h1 style={{ fontSize: 34 }}>{mode === "in" ? "Sign in" : "Reset password"}</h1>
      <label className="l">Email<input className="f" name="e" type="email" required autoComplete="email" /></label>
      {mode === "in" && <label className="l">Password<input className="f" name="p" type="password" required autoComplete="current-password" /></label>}
      <button className="btn gold" disabled={busy}>{busy && <span className="spin" />} {mode === "in" ? "Sign in" : "Send reset link"}</button>
      {msg && <p className="notice">{msg}</p>}
      <p className="mut" style={{ fontSize: 14, margin: 0 }}>
        {mode === "in" ? (
          <>New here? <Link href="/">Start the free 1-day trial</Link> · <a href="#" onClick={(e) => { e.preventDefault(); setMode("reset"); }}>Forgot password</a></>
        ) : (
          <a href="#" onClick={(e) => { e.preventDefault(); setMode("in"); }}>Back to sign in</a>
        )}
      </p>
    </form>
  );
}
