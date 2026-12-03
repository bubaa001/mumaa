/** Used only if the live rate can't be reached (USD to TSh, 3 Dec 2026). */
const FALLBACK = 2682.9;

/** Tanzanian shillings for 1 unit of the account currency (USC = 1/100 USD). Null for other currencies. */
export async function tshRate(currency: string): Promise<{ rate: number; live: boolean } | null> {
  const per = currency === "USC" ? 0.01 : currency === "USD" ? 1 : null;
  if (per === null) return null;
  try {
    const res = await fetch("https://open.er-api.com/v6/latest/USD", { next: { revalidate: 43_200 }, signal: AbortSignal.timeout(3000) });
    const tzs = ((await res.json()) as { rates?: { TZS?: number } }).rates?.TZS;
    if (res.ok && typeof tzs === "number" && tzs > 500 && tzs < 20_000) return { rate: tzs * per, live: true };
  } catch { /* use the fallback */ }
  return { rate: FALLBACK * per, live: false };
}
