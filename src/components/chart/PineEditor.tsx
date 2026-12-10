"use client";
// Pine-style editor (owner): write, check, save and add your own indicators. Scripts run in our own
// Pine-compatible engine, so most indicator code from TradingView works as it is.
import { useEffect, useMemo, useRef, useState } from "react";
import { PineError, runPine, type Bar, type RunOut } from "@/lib/pine/run";
import { BUILTINS, TEMPLATES } from "@/lib/pine/library";
import { deleteScript, indKey, saveScript, type ScriptRow } from "@/lib/indicators";

const KW = /\b(if|else|for|to|by|while|var|varip|and|or|not|true|false|na|switch|break|continue|export|import|method|type)\b/;

/** Your own Daily Break script: it is built into the app, so the editor hands it to the built-in. */
const isDailyBreak = (s: string) => /^\s*indicator\(\s*["']Daily Break["']/m.test(s);

/** Custom types (`type Zone` …) aren't in this engine yet; catch them first so the message says so. */
function findCustomType(src: string): number {
  const ls = src.split("\n");
  for (let i = 0; i < ls.length; i++) if (/^\s*(export\s+)?type\s+[A-Za-z_]\w*\s*(\/\/.*)?$/.test(ls[i])) return i + 1;
  return 0;
}

function esc(s: string) {
  return s.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]!);
}

function highlight(src: string) {
  const re = /(\/\/.*$)|("(?:[^"\\]|\\.)*"?|'(?:[^'\\]|\\.)*'?)|(#[0-9a-fA-F]{6,8}\b)|(\b\d*\.?\d+(?:[eE][+-]?\d+)?\b)|(\b(?:ta|math|input|color|str|array|strategy|request|plot|shape|location|hline|barstate|syminfo|timeframe|size|display|format)\.\w+)|(\b[A-Za-z_]\w*(?=\s*\())|(\b(?:int|float|bool|string|series|simple|const)\b)|(\b[A-Za-z_]\w*\b)/gm;
  return src
    .split("\n")
    .map((line) =>
      line.replace(re, (m, c, s, col, n, ns, fn, ty, id) => {
        if (c) return `<i class="hc">${esc(m)}</i>`;
        if (s) return `<i class="hs">${esc(m)}</i>`;
        if (col) return `<i class="hcol" style="--sw:${m}">${esc(m)}</i>`;
        if (n) return `<i class="hn">${m}</i>`;
        if (ns) return `<i class="hns">${esc(m)}</i>`;
        if (fn) return `<i class="hf">${esc(m)}</i>`;
        if (ty) return `<i class="ht">${m}</i>`;
        if (id && KW.test(id)) return `<i class="hk">${m}</i>`;
        return esc(m);
      }),
    )
    .join("\n");
}

interface Props {
  scripts: ScriptRow[];
  bars: Bar[];
  tf: string;
  sym: string;
  canSave: boolean;
  onAdd: (key: string) => void;
  openId: string | null;
  setOpenId: (id: string | null) => void;
  toast: (t: string, b?: string) => void;
}

export default function PineEditor({ scripts, bars, tf, sym, canSave, onAdd, openId, setOpenId, toast }: Props) {
  const [name, setName] = useState("My indicator");
  const [src, setSrc] = useState(TEMPLATES[0].src);
  const [members, setMembers] = useState(false);
  const [id, setId] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const [res, setRes] = useState<{ ok: RunOut | null; err: PineError | null; builtin?: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [menu, setMenu] = useState<null | "new" | "open">(null);
  const ta = useRef<HTMLTextAreaElement>(null);
  const pre = useRef<HTMLPreElement>(null);
  const gut = useRef<HTMLDivElement>(null);

  // load a script picked elsewhere (the Indicators tab's "Edit")
  useEffect(() => {
    if (!openId) return;
    if (openId.startsWith("builtin:")) {
      const b = BUILTINS.find((x) => indKey.builtin(x.key) === openId);
      if (b) {
        setId(null);
        setName(`${b.name} (copy)`);
        setSrc(b.src);
        setMembers(false);
        setDirty(true);
      }
    } else {
      const s = scripts.find((x) => indKey.script(x.id) === openId);
      if (s) {
        setId(s.id);
        setName(s.name);
        setSrc(s.source);
        setMembers(s.members);
        setDirty(false);
      }
    }
    setRes(null);
    setOpenId(null);
  }, [openId, scripts, setOpenId]);

  const lines = useMemo(() => src.split("\n").length, [src]);
  const hl = useMemo(() => highlight(src) + "\n", [src]);

  const check = (s = src) => {
    if (isDailyBreak(s)) {
      setRes({ ok: null, err: null, builtin: true });
      return null;
    }
    const tl = findCustomType(s);
    if (tl) {
      setRes({ ok: null, err: new PineError("This editor can't run custom types (type …) yet. The script is fine on TradingView; see \"What this editor runs\" below.", tl) });
      return null;
    }
    try {
      const ok = runPine(s, bars.length ? bars : [{ t: Date.now(), o: 1, h: 1, l: 1, c: 1, v: 1 }], {}, tf, sym);
      setRes({ ok, err: null });
      return ok;
    } catch (e) {
      setRes({ ok: null, err: e instanceof PineError ? e : new PineError(String(e), 0) });
      return null;
    }
  };

  const addBuiltin = () => {
    onAdd("native:db");
    toast("Daily Break added to the chart", "Using the built-in version. Change its inputs under Daily Break settings.");
  };

  const save = async (andAdd: boolean) => {
    if (isDailyBreak(src)) {
      check();
      if (andAdd) addBuiltin();
      else toast("Daily Break is already built in", "Nothing to save. Use Save and add to chart, or add it from Indicators.");
      return;
    }
    const ok = check();
    if (!ok) return toast("Fix the error first", "See the message under the editor.");
    if (!canSave) return toast("Only the owner can save scripts");
    setBusy(true);
    const r = await saveScript({ id: id ?? undefined, name: name.trim() || ok.title, source: src, members, owner_on: true });
    setBusy(false);
    if (r.error || !r.row) return toast("Could not save", r.error);
    setId(r.row.id);
    setDirty(false);
    if (andAdd) {
      onAdd(indKey.script(r.row.id));
      toast("Saved and added to the chart", r.row.name);
    } else toast("Script saved", r.row.name);
  };

  const onKey = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    const t = e.currentTarget;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
      e.preventDefault();
      save(false);
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
      e.preventDefault();
      save(true);
      return;
    }
    const a = t.selectionStart, b = t.selectionEnd;
    const ins = (txt: string, caret = txt.length) => {
      const v = src.slice(0, a) + txt + src.slice(b);
      setSrc(v);
      setDirty(true);
      requestAnimationFrame(() => {
        t.selectionStart = t.selectionEnd = a + caret;
      });
    };
    if (e.key === "Tab") {
      e.preventDefault();
      ins("    ");
    } else if (e.key === "Enter") {
      const lineStart = src.lastIndexOf("\n", a - 1) + 1;
      const line = src.slice(lineStart, a);
      const ind = /^\s*/.exec(line)![0];
      const more = /(=>\s*$)|^\s*(if|else|for|while)\b/.test(line) ? "    " : "";
      e.preventDefault();
      ins("\n" + ind + more);
    }
  };
  const sync = () => {
    const t = ta.current!;
    if (pre.current) {
      pre.current.scrollTop = t.scrollTop;
      pre.current.scrollLeft = t.scrollLeft;
    }
    if (gut.current) gut.current.scrollTop = t.scrollTop;
  };
  const jump = (line: number) => {
    const t = ta.current;
    if (!t || line < 1) return;
    const at = src.split("\n").slice(0, line - 1).join("\n").length + (line > 1 ? 1 : 0);
    t.focus();
    t.selectionStart = at;
    t.selectionEnd = at + (src.split("\n")[line - 1]?.length ?? 0);
    t.scrollTop = Math.max(0, (line - 4) * 20);
    sync();
  };

  return (
    <div className="pine">
      <div className="pine-bar">
        <input className="f pine-name" value={name} onChange={(e) => { setName(e.target.value); setDirty(true); }} aria-label="Script name" />
        {dirty && <span className="mut" style={{ fontSize: 12 }}>unsaved</span>}
        <div style={{ position: "relative" }}>
          <button className="btn sm" aria-expanded={menu === "new"} onClick={() => setMenu(menu === "new" ? null : "new")}>New</button>
          {menu === "new" && (
            <div className="pop pine-menu">
              {TEMPLATES.map((t) => (
                <button key={t.name} onClick={() => { setId(null); setName(t.name === "Blank indicator" ? "My indicator" : t.name); setSrc(t.src); setMembers(false); setDirty(true); setRes(null); setMenu(null); }}>{t.name}</button>
              ))}
              <div className="flyh">Copy a built-in</div>
              {BUILTINS.map((b) => (
                <button key={b.key} onClick={() => { setId(null); setName(`${b.name} (copy)`); setSrc(b.src); setMembers(false); setDirty(true); setRes(null); setMenu(null); }}>{b.name}</button>
              ))}
            </div>
          )}
        </div>
        <div style={{ position: "relative" }}>
          <button className="btn sm" aria-expanded={menu === "open"} onClick={() => setMenu(menu === "open" ? null : "open")} disabled={!scripts.length}>Open</button>
          {menu === "open" && (
            <div className="pop pine-menu">
              {scripts.map((s) => (
                <button key={s.id} onClick={() => { setId(s.id); setName(s.name); setSrc(s.source); setMembers(s.members); setDirty(false); setRes(null); setMenu(null); }}>
                  {s.name} {s.members ? <span className="pill gold" style={{ marginLeft: 6 }}>members</span> : null}
                </button>
              ))}
            </div>
          )}
        </div>
        <label className="chk" style={{ fontSize: 13, padding: "4px 8px" }} title="Members can find this script in their Indicators tab">
          <input type="checkbox" checked={members} onChange={(e) => { setMembers(e.target.checked); setDirty(true); }} /> Members can use it
        </label>
        <span style={{ flex: 1 }} />
        <button className="btn sm ghost" onClick={() => check()}>Check</button>
        {id && (
          <button className="btn sm danger" onClick={async () => { await deleteScript(id); toast("Script deleted", name); setId(null); setDirty(true); }}>Delete</button>
        )}
        <button className="btn sm" disabled={busy} onClick={() => save(false)} title="Ctrl+S">Save</button>
        <button className="btn sm gold" disabled={busy} onClick={() => save(true)} title="Ctrl+Enter">{busy ? <span className="spin" /> : null}Save and add to chart</button>
      </div>
      <div className="pine-ed">
        <div className="pine-gut" ref={gut} aria-hidden="true">
          {Array.from({ length: lines }, (_, k) => (
            <div key={k} className={res?.err?.line === k + 1 ? "errl" : undefined}>{k + 1}</div>
          ))}
        </div>
        <div className="pine-code">
          <pre ref={pre} aria-hidden="true" dangerouslySetInnerHTML={{ __html: hl }} />
          <textarea
            ref={ta}
            value={src}
            spellCheck={false}
            autoCapitalize="off"
            autoCorrect="off"
            aria-label="Pine script code"
            onChange={(e) => { setSrc(e.target.value); setDirty(true); }}
            onKeyDown={onKey}
            onScroll={sync}
          />
        </div>
      </div>
      <div className="pine-out" role="status">
        {!res && <span className="mut">Ctrl+S saves · Ctrl+Enter saves and adds to the chart. Runs on the {sym} candles on screen.</span>}
        {res?.builtin && (
          <span>
            <b className="up">Daily Break</b> is built into the app, so it runs as the built-in version (same inputs under Daily Break settings) instead of in this editor.{" "}
            <button className="btn sm gold" onClick={addBuiltin}>Add Daily Break to chart</button>
          </span>
        )}
        {res?.err && (
          <button className="pine-err" onClick={() => jump(res.err!.line)}>
            <b>Error{res.err.line ? ` on line ${res.err.line}` : ""}:</b> {res.err.message}
          </button>
        )}
        {res?.ok && (
          <span>
            <b className="up">Compiled</b> “{res.ok.title}” in {res.ok.ms} ms · {res.ok.overlay ? "on the price chart" : "in its own pane"} · {res.ok.plots.length} plot{res.ok.plots.length === 1 ? "" : "s"}
            {res.ok.shapes.length ? ` · ${res.ok.shapes.length} marks` : ""}
            {res.ok.inputs.length ? ` · ${res.ok.inputs.length} inputs` : ""}
            {res.ok.alerts.length ? ` · ${res.ok.alerts.length} alert conditions` : ""}
            {res.ok.warnings.map((w) => (
              <span key={w} className="pine-warn">{w}</span>
            ))}
          </span>
        )}
      </div>
      <details className="pine-help">
        <summary>What this editor runs</summary>
        <p>
          Real Pine Script only runs inside TradingView, so this is our own Pine-compatible engine. It runs the parts most indicators use: <code>indicator()</code>, <code>input.*</code>, variables, <code>var</code>, <code>:=</code>,
          <code>if / else</code>, <code>for</code>, your own functions, tuples, history like <code>close[1]</code>, <code>ta.*</code> (sma, ema, rma, wma, hma, vwma, rsi, atr, macd, bb, stoch, cci, mfi, vwap, obv, dmi,
          supertrend, highest, lowest, crossover, crossunder, pivothigh, pivotlow, valuewhen, barssince, linreg …), <code>math.*</code>, <code>color.*</code>, <code>plot</code>, <code>plotshape</code>, <code>plotchar</code>,
          <code>hline</code>, <code>bgcolor</code>, <code>barcolor</code> and <code>alertcondition</code>.
        </p>
        <p>
          Not yet: custom types (<code>type</code>), <code>request.security</code> (other timeframes), <code>strategy.*</code> orders, and labels / lines / boxes / tables. Your full Daily Break script uses those, which is why it is built into the app
          instead.
        </p>
      </details>
    </div>
  );
}
