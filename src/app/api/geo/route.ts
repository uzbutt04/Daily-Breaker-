// The visitor's country (from Vercel's free location header). Used for the globe on the home page.
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

const NAMES: Record<string, string> = { AU: "Australia", US: "United States", GB: "United Kingdom", IN: "India", DE: "Germany", CA: "Canada", AE: "UAE", NG: "Nigeria", BR: "Brazil", PH: "Philippines", JP: "Japan", SG: "Singapore", TH: "Thailand", SA: "Saudi Arabia", NZ: "New Zealand", NL: "Netherlands", IE: "Ireland", QA: "Qatar", PK: "Pakistan", FR: "France", ES: "Spain", IT: "Italy", ID: "Indonesia", MY: "Malaysia", VN: "Vietnam", ZA: "South Africa", TR: "Turkey", KR: "South Korea", HK: "Hong Kong" };

export function GET(req: Request) {
  const code = req.headers.get("x-vercel-ip-country") ?? "";
  return NextResponse.json({ code, country: NAMES[code] ?? (code || null) });
}
