import ChartPage from "./ChartPage";

export const metadata = { title: "Live chart · Daily Breaker" };

export default async function Page({ searchParams }: { searchParams: Promise<{ sym?: string; mode?: string }> }) {
  const sp = await searchParams;
  return <ChartPage sym={sp.sym} mode={sp.mode} />;
}
