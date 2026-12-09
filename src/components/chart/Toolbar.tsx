"use client";
// TradingView-style left toolbar: grouped tools with fly-out menus, plus magnet, stay-in-drawing mode,
// lock, hide, zoom out, undo / redo and remove.
import { useEffect, useRef, useState } from "react";
import { GROUPS, ICON, type ToolId } from "./drawings";

const Ico = ({ id }: { id: string }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" dangerouslySetInnerHTML={{ __html: ICON[id] ?? "" }} />
);

interface Props {
  tool: ToolId;
  setTool: (t: ToolId) => void;
  magnet: boolean;
  setMagnet: (v: boolean) => void;
  keep: boolean;
  setKeep: (v: boolean) => void;
  lockAll: boolean;
  setLockAll: (v: boolean) => void;
  hide: boolean;
  setHide: (v: boolean) => void;
  onZoomOut: () => void;
  onUndo: () => void;
  onRedo: () => void;
  canUndo: boolean;
  canRedo: boolean;
  count: number;
  hasSel: boolean;
  onDeleteSel: () => void;
  onClear: () => void;
}

export default function Toolbar(p: Props) {
  const [last, setLast] = useState<Record<string, ToolId>>({});
  const [open, setOpen] = useState<string | null>(null);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    try {
      setLast(JSON.parse(localStorage.getItem("db.tools") ?? "{}"));
    } catch {
      /* defaults */
    }
  }, []);
  useEffect(() => {
    const h = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && setOpen(null);
    document.addEventListener("pointerdown", h);
    return () => document.removeEventListener("pointerdown", h);
  }, []);

  const pick = (g: string, t: ToolId) => {
    const n = { ...last, [g]: t };
    setLast(n);
    localStorage.setItem("db.tools", JSON.stringify(n));
    p.setTool(t);
    setOpen(null);
  };

  return (
    <div className="tools" role="toolbar" aria-label="Drawing tools" ref={ref}>
      {GROUPS.map((g) => {
        const cur = g.tools.find((t) => t[0] === p.tool) ? p.tool : (last[g.id] ?? g.tools[0][0]);
        const curName = g.tools.find((t) => t[0] === cur)?.[1] ?? g.label;
        const active = g.tools.some((t) => t[0] === p.tool);
        return (
          <div className="tgrp" key={g.id}>
            <button aria-label={curName} title={curName} aria-pressed={active} onClick={() => pick(g.id, active && cur !== "cursor" ? "cursor" : cur)}>
              <Ico id={cur} />
            </button>
            {g.tools.length > 1 && (
              <button className="tmore" aria-label={`More ${g.label.toLowerCase()}`} aria-expanded={open === g.id} onClick={() => setOpen(open === g.id ? null : g.id)}>
                <svg viewBox="0 0 8 8" aria-hidden="true"><path d="M2 1l4 3-4 3z" fill="currentColor" /></svg>
              </button>
            )}
            {open === g.id && (
              <div className="fly" role="menu" aria-label={g.label}>
                <div className="flyh">{g.label}</div>
                {g.tools.map(([id, name, key]) => (
                  <button key={id} role="menuitem" aria-current={p.tool === id} onClick={() => pick(g.id, id)}>
                    <Ico id={id} />
                    <span>{name}</span>
                    {key && <kbd>{key}</kbd>}
                  </button>
                ))}
              </div>
            )}
          </div>
        );
      })}
      <button aria-label="Zoom out" title="Zoom out" onClick={p.onZoomOut}>
        <Ico id="zoomout" />
      </button>
      <hr />
      <button aria-label="Magnet: snap to candle prices" title="Magnet: snap to candle open, high, low, close" aria-pressed={p.magnet} onClick={() => p.setMagnet(!p.magnet)}>
        <Ico id="magnet" />
      </button>
      <button aria-label="Stay in drawing mode" title="Stay in drawing mode (draw several in a row)" aria-pressed={p.keep} onClick={() => p.setKeep(!p.keep)}>
        <Ico id="keep" />
      </button>
      <button aria-label="Lock all drawings" title="Lock all drawings" aria-pressed={p.lockAll} onClick={() => p.setLockAll(!p.lockAll)}>
        <Ico id="lock" />
      </button>
      <button aria-label="Hide all drawings" title="Hide all drawings" aria-pressed={p.hide} onClick={() => p.setHide(!p.hide)}>
        <Ico id="eye" />
      </button>
      <hr />
      <button aria-label="Undo" title="Undo (Ctrl+Z)" disabled={!p.canUndo} onClick={p.onUndo}>
        <Ico id="undo" />
      </button>
      <button aria-label="Redo" title="Redo (Ctrl+Y)" disabled={!p.canRedo} onClick={p.onRedo}>
        <Ico id="redo" />
      </button>
      <div className="tgrp">
        <button aria-label="Remove drawings" title="Remove drawings" aria-expanded={open === "trash"} onClick={() => (p.hasSel ? p.onDeleteSel() : setOpen(open === "trash" ? null : "trash"))}>
          <Ico id="trash" />
        </button>
        {open === "trash" && (
          <div className="fly" role="menu">
            <div className="flyh">Remove</div>
            <button role="menuitem" disabled={!p.count} onClick={() => { p.onClear(); setOpen(null); }}>
              <Ico id="trash" />
              <span>Remove {p.count} drawing{p.count === 1 ? "" : "s"} on this coin</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
