"use client";
// The script's Setup / Confirmation inputs. Used on the chart (per browser) and in the owner console (for signals).
import type { ModeId } from "@/lib/engine/types";
import { MODES, modeById } from "@/lib/engine/modes";
import { EXIT_OPTIONS, SCRIPT_DEFAULTS, type StratSettings } from "@/lib/stratSettings";

interface Props {
  value: StratSettings;
  onChange: (v: StratSettings) => void;
  /** chart only */
  modeId?: ModeId;
  setModeId?: (m: ModeId) => void;
  hist?: boolean;
  setHist?: (v: boolean) => void;
  modes?: ModeId[];
}

const Lbl = ({ t, children, hint }: { t: string; children: React.ReactNode; hint?: string }) => (
  <label style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr) 150px", gap: 10, alignItems: "center", fontSize: 13.5, padding: "4px 0" }} title={hint}>
    <span>{t}</span>
    {children}
  </label>
);

const Chk = ({ t, on, set, hint }: { t: string; on: boolean; set: (v: boolean) => void; hint?: string }) => (
  <label className="chk" title={hint} style={{ fontSize: 13.5 }}>
    <input type="checkbox" checked={on} onChange={(e) => set(e.target.checked)} /> {t}
  </label>
);

export default function StrategyForm({ value: v, onChange, modeId, setModeId, hist, setHist, modes }: Props) {
  const set = <K extends keyof StratSettings>(k: K, x: StratSettings[K]) => onChange({ ...v, [k]: x });
  const num = (k: "zoneLife" | "rejWait" | "retWait" | "minScore" | "wideStop", step = 1) => (
    <input className="f" type="number" min={0} step={step} value={v[k]} onChange={(e) => set(k, Number(e.target.value))} style={{ minHeight: 34, fontSize: 14, padding: "4px 8px" }} />
  );
  const m = modeId ? modeById(modeId) : null;
  return (
    <div>
      <h4 style={{ margin: "2px 0 6px", fontSize: 12, letterSpacing: ".08em", textTransform: "uppercase", color: "var(--mut, #8E95A8)" }}>Setup</h4>
      {modeId && setModeId && (
        <Lbl t="Mode">
          <select className="f" value={modeId} onChange={(e) => setModeId(e.target.value as ModeId)} style={{ minHeight: 34, fontSize: 14, padding: "4px 8px" }}>
            {MODES.filter((x) => !modes || modes.includes(x.id)).map((x) => (
              <option key={x.id} value={x.id}>{x.name} entry</option>
            ))}
          </select>
        </Lbl>
      )}
      <Chk t="Short setups" on={v.shorts} set={(x) => set("shorts", x)} hint="Script notes: 57% win at 1R, 52% at 2R" />
      <Chk t="Long setups (script notes: tested 39%)" on={v.longs} set={(x) => set("longs", x)} />
      <Chk t="Entry 1: fair value gap" on={v.useFvg} set={(x) => set("useFvg", x)} />
      <Chk t="Entry 2: order block" on={v.useOb} set={(x) => set("useOb", x)} />
      <Lbl t="Exit">
        <select className="f" value={v.exit} onChange={(e) => set("exit", e.target.value as StratSettings["exit"])} style={{ minHeight: 34, fontSize: 14, padding: "4px 8px" }}>
          {EXIT_OPTIONS.map(([k, l]) => (
            <option key={k} value={k}>{l}</option>
          ))}
        </select>
      </Lbl>
      <Lbl t="Zone stays valid for (structure candles)">{num("zoneLife")}</Lbl>
      <Lbl t={`Wait for rejection after touch (candles, 0 = auto${m ? ` ${m.rejW}` : ""})`}>{num("rejWait")}</Lbl>
      <Lbl t="Entry style">
        <select className="f" value={v.entryStyle} onChange={(e) => set("entryStyle", e.target.value as StratSettings["entryStyle"])} style={{ minHeight: 34, fontSize: 14, padding: "4px 8px" }}>
          <option value="retest">Get ready → wait for retest</option>
          <option value="instant">Instant on rejection</option>
        </select>
      </Lbl>
      <Lbl t={`Retest wait (candles, 0 = auto${m ? ` ${m.retW}` : ""})`}>{num("retWait")}</Lbl>
      {setHist && (
        <Lbl t="History">
          <select className="f" value={hist ? "all" : "clean"} onChange={(e) => setHist(e.target.value === "all")} style={{ minHeight: 34, fontSize: 14, padding: "4px 8px" }}>
            <option value="clean">Clean · latest setup only</option>
            <option value="all">Show all past setups</option>
          </select>
        </Lbl>
      )}
      <h4 style={{ margin: "12px 0 6px", fontSize: 12, letterSpacing: ".08em", textTransform: "uppercase", color: "var(--mut, #8E95A8)" }}>Confirmation</h4>
      <Lbl t="Trade + alert only when score is at least" hint="Score = 1 + coin daily trend + BTC daily trend + London/NY hours + wide zone stop">{num("minScore")}</Lbl>
      <Lbl t={`Wide stop threshold % (0 = auto${m ? ` ${m.wide}` : ""})`}>{num("wideStop", 0.1)}</Lbl>
      <Chk t="Also require 24h delta on your side (Δ)" on={v.useDelta} set={(x) => set("useDelta", x)} />
      <button className="btn sm ghost" style={{ marginTop: 8 }} onClick={() => onChange(SCRIPT_DEFAULTS)}>
        Reset to the script&apos;s defaults
      </button>
    </div>
  );
}
