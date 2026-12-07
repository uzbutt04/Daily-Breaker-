export const prec = (p: number) => (p >= 1000 ? 1 : p >= 100 ? 2 : p >= 1 ? 3 : p >= 0.01 ? 4 : p >= 0.0001 ? 6 : 8);

export const fmt = (p: number | null | undefined) =>
  p === null || p === undefined || !Number.isFinite(p)
    ? "—"
    : Number(p).toLocaleString("en-AU", { minimumFractionDigits: prec(Math.abs(p)), maximumFractionDigits: prec(Math.abs(p)) });

/** plain number for copying into an exchange (no thousands separators) */
export const plain = (p: number) => p.toFixed(prec(Math.abs(p)));

export const pctOf = (a: number, b: number) => `${((Math.abs(a - b) / b) * 100).toFixed(1)}%`;

export const signedPct = (v: number) => `${v >= 0 ? "+" : "−"}${Math.abs(v).toFixed(2)}%`;

export const signedR = (r: number) => `${r >= 0 ? "+" : "−"}${Math.abs(r).toFixed(r % 1 === 0 ? 1 : 2)}R`;

export const tStr = (ms: number) =>
  new Date(ms).toLocaleString("en-AU", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

export const ago = (ms: number) => {
  const m = (Date.now() - ms) / 60000;
  if (m < 1) return "just now";
  if (m < 60) return `${Math.floor(m)} min ago`;
  const h = m / 60;
  if (h < 48) return `${Math.floor(h)}h ago`;
  return `${Math.floor(h / 24)}d ago`;
};

export const usd = (v: number) => `${v < 0 ? "−" : ""}$${Math.abs(v).toFixed(2)}`;
