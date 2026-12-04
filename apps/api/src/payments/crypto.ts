import { env } from '../core/env';
import { logger } from '../core/logger';

/**
 * Tether's USD₮ on TON: the jetton master contract wallets need to send it. 6 decimals. Checked
 * against tonapi.io on 2026-12-04 ("Tether USD", whitelisted).
 */
export const TON_USDT_MASTER = 'EQCxE6mUtQJKFnGfaROTKOt1lZbDiiX1kCixRv7Nw2Id_sDs';

/** FAITH's own wallet, as a founder set it. */
export type CryptoWallet = { enabled: boolean; network: 'TON'; address: string; usdt: boolean; ton: boolean; note?: string | null };

export type CryptoOption = {
  asset: 'USDT' | 'TON';
  /** What the payer sends, in whole coins with two decimals, rounded up so it never falls short. */
  amount: string;
  /** Opens the payer's wallet (Tonkeeper, Telegram Wallet, MyTonWallet) with everything filled in. */
  link: string;
  /** For TON: dollars per TON the amount was worked out with. */
  rate?: string;
};

const ceilDiv = (a: bigint, b: bigint) => (a + b - 1n) / b;
const twoDecimals = (cents: bigint) => `${cents / 100n}.${(cents % 100n).toString().padStart(2, '0')}`;

/** A `ton://transfer` link: the standard every TON wallet opens, with the amount and comment set. */
export function tonTransferLink(address: string, units: bigint, comment: string, jetton?: string) {
  const q = new URLSearchParams();
  if (jetton) q.set('jetton', jetton);
  q.set('amount', units.toString());
  q.set('text', comment);
  return `ton://transfer/${address}?${q.toString()}`;
}

/**
 * What to send for a payment, in USD₮ and in TON.
 * - `usdCents` comes from the Central Bank's rate, as for any amount shown in dollars.
 * - `tonUsd` is TON's current price; without it there is no TON option.
 * Amounts round up to the cent, so a payer who sends what is shown never pays too little.
 */
export function cryptoOptions(wallet: CryptoWallet, usdCents: bigint | null, tonUsd: number | null, comment: string): CryptoOption[] {
  if (usdCents === null || usdCents <= 0n) return [];
  const out: CryptoOption[] = [];
  if (wallet.usdt) {
    out.push({ asset: 'USDT', amount: twoDecimals(usdCents), link: tonTransferLink(wallet.address, usdCents * 10_000n, comment, TON_USDT_MASTER) });
  }
  if (wallet.ton && tonUsd && Number.isFinite(tonUsd) && tonUsd > 0) {
    // Hundredths of a TON, rounded up; 1 TON = 10^9 nanoton.
    const priceMicro = BigInt(Math.round(tonUsd * 1_000_000));
    const hundredths = ceilDiv(usdCents * 1_000_000n, priceMicro);
    out.push({ asset: 'TON', amount: twoDecimals(hundredths), link: tonTransferLink(wallet.address, hundredths * 10_000_000n, comment), rate: tonUsd.toFixed(4) });
  }
  return out;
}

/** Dollars for an amount: as is for dollars, through the Central Bank's soum rate otherwise. */
export function toUsdCents(amountMinor: bigint, currency: string, uzsPerUsdMicro: bigint | null): bigint | null {
  if (currency === 'USD') return amountMinor;
  if (currency !== 'UZS' || !uzsPerUsdMicro || uzsPerUsdMicro <= 0n) return null;
  // Soum are stored in tiyin (1/100), and the rate is micro-soum per dollar.
  return ceilDiv(amountMinor * 1_000_000n, uzsPerUsdMicro);
}

const PRICE_TTL_MS = 5 * 60_000;
let cached: { url: string; price: number; at: number } | null = null;

/**
 * TON's dollar price from TON_PRICE_URL (tonapi.io's public rates), asked at most every five
 * minutes. Anything wrong (no answer in 4 s, an odd reply) gives null, and payers see USD₮ only.
 */
export async function tonUsdPrice(): Promise<number | null> {
  const url = env.TON_PRICE_URL;
  if (!url) return null;
  if (cached && cached.url === url && Date.now() - cached.at < PRICE_TTL_MS) return cached.price;
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(4_000), headers: { accept: 'application/json' } });
    if (!res.ok) throw new Error(`status ${res.status}`);
    const body = (await res.json()) as { rates?: { TON?: { prices?: { USD?: unknown } } } };
    const price = Number(body.rates?.TON?.prices?.USD);
    if (!Number.isFinite(price) || price <= 0) throw new Error('no TON price in the reply');
    cached = { url, price, at: Date.now() };
    return price;
  } catch (err) {
    logger.warn({ err: (err as Error).message }, 'TON price unavailable');
    // A recent price is better than none while the source is briefly away.
    return cached && cached.url === url && Date.now() - cached.at < 4 * PRICE_TTL_MS ? cached.price : null;
  }
}
