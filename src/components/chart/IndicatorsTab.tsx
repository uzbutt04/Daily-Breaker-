"use client";
// The Indicators tab: pick indicators for the chart. The owner also sees on/off switches for himself and members.
import { useState } from "react";
import type { Access } from "@/lib/indicators";

export interface CatItem {
  key: string;
  name: string;
  about: string;
  kind: "native" | "builtin" | "script";
}

interface Props {
  catalog: CatItem[];
  isOwner: boolean;
  canEdit: boolean;
  allowed: (k: string) => boolean;
  accessOf: (k: string) => Access;
  setAccessFor: (k: string, who: keyof Access, on: boolean) => void;
  onChart: (k: string) => number;
  onAdd: (k: string) => void;
  onRemove: (k: string) => void;
  onEdit: (k: string) => void;
}

const Sw = ({ on, label, onClick }: { on: boolean; label: string; onClick: () => void }) => <button className="sw sm" role="switch" aria-checked={on} aria-label={label} title={label} onClick={onClick} />;

export default function IndicatorsTab(p: Props) {
  const [q, setQ] = useState("");
  const [cat, setCat] = useState<"all" | "native" | "builtin" | "script">("all");
  const qq = q.trim().toLowerCase();
  const list = p.catalog.filter((c) => (p.isOwner || p.allowed(c.key)) && (cat === "all" || c.kind === cat) && (!qq || `${c.name} ${c.about}`.toLowerCase().includes(qq)));
  const groups: [CatItem["kind"], string][] = [
    ["native", "Daily Breaker"],
    ["builtin", "Built-in"],
    ["script", p.isOwner ? "Your scripts" : "Scripts from the owner"],
  ];

  return (
    <div className="indtab">
      <div className="indtab-top">
        <input className="f" placeholder="Search indicators" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search indicators" style={{ maxWidth: 320, minHeight: 38 }} />
        <div className="tabs" role="group" aria-label="Category">
          {([["all", "All"], ["native", "Daily Breaker"], ["builtin", "Built-in"], ["script", p.isOwner ? "Your scripts" : "Owner's scripts"]] as const).map(([k, n]) => (
            <button key={k} aria-pressed={cat === k} onClick={() => setCat(k)} style={{ minHeight: 32, fontSize: 13 }}>{n}</button>
          ))}
        </div>
        {p.isOwner && <span className="mut" style={{ fontSize: 12.5, marginLeft: "auto" }}>Switches: <b className="grad">Me</b> = in your list · <b className="grad">Members</b> = members can use it</span>}
      </div>
      <div className="indlist">
        {groups.map(([k, title]) => {
          const items = list.filter((x) => x.kind === k);
          if (!items.length) return k === "script" && p.isOwner && (cat === "all" || cat === "script") ? (
            <div key={k}>
              <h4>{title}</h4>
              <p className="mut" style={{ fontSize: 13.5, margin: "4px 2px 10px" }}>No scripts yet. Open the Pine Editor tab to write one, or copy a built-in from its Edit button.</p>
            </div>
          ) : null;
          return (
            <div key={k}>
              <h4>{title}</h4>
              {items.map((c) => {
                const n = p.onChart(c.key);
                const ok = p.allowed(c.key);
                const a = p.accessOf(c.key);
                return (
                  <div className={`indrow${ok ? "" : " off"}`} key={c.key}>
                    <div className="grow">
                      <b>{c.name}</b>
                      {n > 0 && <span className="pill gold" style={{ marginLeft: 8 }}>on chart{n > 1 ? ` ×${n}` : ""}</span>}
                      {!ok && <span className="pill" style={{ marginLeft: 8 }}>off for you</span>}
                      <small>{c.about}</small>
                    </div>
                    {p.isOwner && (
                      <div className="indsw">
                        <label>Me <Sw on={a.owner} label={`${c.name}: show for me`} onClick={() => p.setAccessFor(c.key, "owner", !a.owner)} /></label>
                        <label>Members <Sw on={a.members} label={`${c.name}: members can use it`} onClick={() => p.setAccessFor(c.key, "members", !a.members)} /></label>
                      </div>
                    )}
                    {p.canEdit && c.kind !== "native" && (
                      <button className="btn sm ghost" onClick={() => p.onEdit(c.key)}>{c.kind === "script" ? "Edit" : "Copy to editor"}</button>
                    )}
                    {n > 0 && (
                      <button className="btn sm ghost" onClick={() => p.onRemove(c.key)}>Remove</button>
                    )}
                    {(c.kind !== "native" || n === 0) && (
                      <button className="btn sm gold" disabled={!ok} onClick={() => p.onAdd(c.key)}>{n > 0 ? "Add again" : "Add"}</button>
                    )}
                  </div>
                );
              })}
            </div>
          );
        })}
        {!list.length && <p className="mut">Nothing matches.</p>}
      </div>
    </div>
  );
}
