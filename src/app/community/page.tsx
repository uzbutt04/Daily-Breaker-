"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useApp } from "@/components/AppProvider";
import { sb } from "@/lib/supabase/browser";
import { fmt } from "@/lib/format";

interface Channel {
  id: string;
  name: string;
  description: string | null;
  read_only: boolean;
}
interface Msg {
  id: number;
  channel: string;
  user_id: string | null;
  author: string;
  role: string;
  body: string;
  signal_id: number | null;
  created_at: string;
}
interface Sig {
  id: number;
  symbol: string;
  side: number;
  mode: string;
  entry: number;
  stop: number;
  tp1: number;
  tp2: number;
}

const when = (iso: string) => {
  const d = new Date(iso);
  const today = new Date().toDateString() === d.toDateString();
  return today ? d.toLocaleTimeString("en-AU", { hour: "2-digit", minute: "2-digit" }) : d.toLocaleDateString("en-AU", { day: "numeric", month: "short" });
};

export default function Community() {
  const { session, profile, testMode, toast } = useApp();
  const c = sb();
  const [chans, setChans] = useState<Channel[]>([]);
  const [chan, setChan] = useState("general");
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [sigs, setSigs] = useState<Record<number, Sig>>({});
  const [online, setOnline] = useState<string[]>([]);
  const [text, setText] = useState("");
  const [slow, setSlow] = useState(false);
  const lastSent = useRef(0);
  const list = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!c || !session) return;
    c.from("channels").select("*").order("sort").then(({ data }) => setChans((data as Channel[]) ?? []));
    c.from("settings").select("value").eq("key", "slow_mode").single().then(({ data }) => setSlow(!!data?.value));
  }, [c, session]);

  useEffect(() => {
    if (!c || !session) return;
    let dead = false;
    c.from("messages")
      .select("*")
      .eq("channel", chan)
      .order("created_at", { ascending: false })
      .limit(100)
      .then(async ({ data }) => {
        if (dead) return;
        const m = ((data as Msg[]) ?? []).reverse();
        setMsgs(m);
        const ids = m.map((x) => x.signal_id).filter((x): x is number => !!x);
        if (ids.length) {
          const { data: s } = await c.from("signals").select("id,symbol,side,mode,entry,stop,tp1,tp2").in("id", ids);
          setSigs((o) => ({ ...o, ...Object.fromEntries(((s as Sig[]) ?? []).map((x) => [x.id, x])) }));
        }
      });
    const ch = c
      .channel(`chat-${chan}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "messages", filter: `channel=eq.${chan}` }, (p) => setMsgs((m) => [...m, p.new as Msg]))
      .on("postgres_changes", { event: "DELETE", schema: "public", table: "messages" }, (p) => setMsgs((m) => m.filter((x) => x.id !== (p.old as Msg).id)))
      .subscribe();
    return () => {
      dead = true;
      c.removeChannel(ch);
    };
  }, [c, session, chan]);

  // who is online (Supabase presence, free)
  useEffect(() => {
    if (!c || !session || !profile) return;
    const ch = c.channel("online", { config: { presence: { key: profile.id } } });
    ch.on("presence", { event: "sync" }, () => {
      const st = ch.presenceState<{ name: string; role: string }>();
      setOnline(Object.values(st).map((v) => `${v[0].name}${v[0].role === "owner" ? " · owner" : ""}`));
    }).subscribe((s) => {
      if (s === "SUBSCRIBED") ch.track({ name: profile.name, role: profile.role });
    });
    return () => {
      c.removeChannel(ch);
    };
  }, [c, session, profile]);

  useEffect(() => {
    list.current?.scrollTo(0, 1e9);
  }, [msgs]);

  const cur = chans.find((x) => x.id === chan);
  const isOwner = profile?.role === "owner";

  async function send(e: React.FormEvent) {
    e.preventDefault();
    const body = text.trim();
    if (!body || !c || !profile) return;
    if (slow && !isOwner && Date.now() - lastSent.current < 30_000) return toast("Slow mode is on", "You can post once every 30 seconds.");
    const { error } = await c.from("messages").insert({ channel: chan, user_id: profile.id, author: profile.name, role: isOwner ? "Owner" : profile.status === "Trial" ? "Trial" : profile.plan, body });
    if (error) return toast("Message not sent", cur?.read_only ? "Only the owner can post in this channel." : error.message);
    lastSent.current = Date.now();
    setText("");
  }

  if (testMode || !session)
    return (
      <div className="wrap" style={{ paddingTop: 20 }}>
        <div className="panel pad" style={{ maxWidth: 640, margin: "6vh auto", textAlign: "center" }}>
          <h1 style={{ fontSize: 36 }}>Community</h1>
          <p className="mut">
            {testMode
              ? "The members' chat switches on once Supabase is connected (step 2 of SETUP.md). It has channels, live messages, a read-only #signals feed and who's online."
              : "Sign in to join the members' chat."}
          </p>
          {!testMode && <Link className="btn gold" href="/login">Sign in</Link>}
        </div>
      </div>
    );

  return (
    <div className="wrap" style={{ paddingTop: 20 }}>
      <div className="panel chat">
        <div className="chans">
          <h3 style={{ fontFamily: "Inter", fontSize: 12, color: "var(--mut)", margin: "4px 8px 8px", fontWeight: 600 }}>Channels</h3>
          {chans.map((x) => (
            <button key={x.id} aria-current={x.id === chan} onClick={() => setChan(x.id)}>
              <span># {x.name}</span>
              {x.read_only && <span className="mut" style={{ fontSize: 12 }}>read only</span>}
            </button>
          ))}
        </div>
        <div className="msgs">
          <div style={{ padding: "12px 18px", borderBottom: "1px solid var(--line)", display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
            <div>
              <b># {cur?.name ?? chan}</b> <span className="mut" style={{ fontSize: 13 }}>{cur?.description}{slow ? " · slow mode on" : ""}</span>
            </div>
          </div>
          <div className="mlist" ref={list} aria-live="polite">
            {msgs.length ? (
              msgs.map((m) => {
                const s = m.signal_id ? sigs[m.signal_id] : null;
                return (
                  <div className="msg" key={m.id}>
                    <div className="av" style={m.role === "Owner" ? { border: "1px solid var(--gold)" } : undefined}>{m.author.slice(0, 2)}</div>
                    <div>
                      <div className="who">
                        {m.author}{" "}
                        <span className={`pill${m.role === "Owner" || m.role === "Bot" ? " gold" : ""}`} style={{ fontSize: 11, padding: "1px 7px" }}>{m.role}</span>
                        <small>{when(m.created_at)}</small>
                        {(isOwner || m.user_id === profile?.id) && (
                          <button className="star" style={{ width: 24, height: 20, fontSize: 11 }} aria-label="Delete message" onClick={() => c!.from("messages").delete().eq("id", m.id)}>✕</button>
                        )}
                      </div>
                      <p>{m.body}</p>
                      {s && (
                        <div className="sigm">
                          {s.symbol} {s.side === -1 ? "SHORT" : "LONG"} · {s.mode}
                          <br />
                          Entry {fmt(s.entry)} · Stop {fmt(s.stop)}
                          <br />
                          TP1 {fmt(s.tp1)} · TP2 {fmt(s.tp2)}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })
            ) : (
              <p className="mut">No messages yet. Say hello.</p>
            )}
          </div>
          <form className="compose" onSubmit={send}>
            <input className="f" value={text} onChange={(e) => setText(e.target.value)} maxLength={2000} placeholder={cur?.read_only ? (isOwner ? "Read-only channel. You can post as owner." : "Read-only channel") : `Message #${cur?.name ?? chan}`} disabled={cur?.read_only && !isOwner} aria-label="Message" />
            <button className="btn gold">Send</button>
          </form>
        </div>
        <div className="people">
          <h3 style={{ fontFamily: "Inter", fontSize: 12, color: "var(--mut)", margin: "4px 2px 8px", fontWeight: 600 }}>Online now</h3>
          {online.map((n, i) => (
            <div key={i}><span className="dot" />{n}</div>
          ))}
        </div>
      </div>
    </div>
  );
}
