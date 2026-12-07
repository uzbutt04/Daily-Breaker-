"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useApp } from "@/components/AppProvider";

const PRICE: Record<string, [number, number]> = { Free: [0, 0], Pro: [39, 390], Elite: [79, 790] };
const PLANS: [string, string, string[], string][] = [
  ["Free", "Get to know the method", ["Signals 24 hours late", "Live chart with all tools", "Community: read and chat", "Price alerts"], "Start free"],
  ["Pro", "For active traders", ["Live signals the moment they trigger", "Alerts in the app and on your phone", "Unlimited alerts and all timeframes", "Daily Break zones on the chart", "Full community access"], "Start 1-day free trial"],
  ["Elite", "Closer to the desk", ["Everything in Pro", "Setups forming, before entry", "Weekly live review session", "Priority answers from the owner"], "Choose Elite"],
];

export default function Pricing() {
  const [bill, setBill] = useState<"m" | "y">("m");
  const { toast, session } = useApp();
  const router = useRouter();
  const y = bill === "y";
  return (
    <div className="wrap">
      <div style={{ textAlign: "center", maxWidth: 680, margin: "0 auto 30px" }}>
        <h1 style={{ fontSize: "clamp(34px,4vw,52px)" }}>Choose your membership</h1>
        <p className="mut" style={{ fontSize: 16.5 }}>Cancel any time. Signals work on every exchange.</p>
        <div className="tabs" style={{ justifyContent: "center", marginTop: 16 }}>
          <button aria-pressed={!y} onClick={() => setBill("m")}>Monthly</button>
          <button aria-pressed={y} onClick={() => setBill("y")}>Yearly · 2 months free</button>
        </div>
      </div>
      <div className="plans">
        {PLANS.map(([n, sub, f, cta]) => (
          <div key={n} className={`panel plan${n === "Pro" ? " best" : ""}`}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
              <h3>{n}</h3>
              {n === "Pro" && <span className="pill gold">Most chosen</span>}
            </div>
            <p className="mut" style={{ margin: "-6px 0 0" }}>{sub}</p>
            <div>
              <span className="price">A${PRICE[n][y ? 1 : 0]}</span> <span className="mut">{PRICE[n][0] ? (y ? "/ year" : "/ month") : "forever"}</span>
            </div>
            <ul>{f.map((x) => <li key={x}>{x}</li>)}</ul>
            <button
              className={`btn ${n === "Pro" ? "gold" : ""}`}
              style={{ marginTop: "auto" }}
              onClick={() => {
                if (!session && n !== "Elite") router.push("/");
                else toast("Payments are not switched on yet", "This is the free test version. Stripe checkout gets added once you are ready to charge.");
              }}
            >
              {cta}
            </button>
          </div>
        ))}
      </div>
      <p className="mock" style={{ textAlign: "center", marginTop: 14 }}>Test version: prices are examples and payments are not switched on.</p>
      <div style={{ maxWidth: 760, margin: "36px auto 0" }}>
        <details className="faq"><summary>Which exchanges can I use?</summary><p>Any. Signals are price levels, so you can place them on Binance, Bybit, MEXC, OKX or any futures exchange.</p></details>
        <details className="faq"><summary>Do you trade for me?</summary><p>No. You decide and place every trade yourself. We never hold your money or ask for exchange keys.</p></details>
        <details className="faq"><summary>Is this financial advice?</summary><p>Signals are general information and don&apos;t consider your situation. Only trade with money you can afford to lose.</p></details>
      </div>
    </div>
  );
}
