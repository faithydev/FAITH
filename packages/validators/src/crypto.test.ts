import { describe, expect, it } from 'vitest';
import { cryptoWalletBody, isTonAddress, receiptBody } from './index';

/** FAITH's own wallet, as the founder gave it (non-bounceable, mainnet). */
const FAITH = 'UQA5rU-pLw9339YpNf0I5YJAEIhbazfZoghf0Kx5dplQYvsp';

describe('TON addresses', () => {
  it('takes a mainnet wallet in every form wallets show', () => {
    expect(isTonAddress(FAITH)).toBe(true);
    // The same account, bounceable, and in the standard base64 alphabet.
    expect(isTonAddress('EQA5rU-pLw9339YpNf0I5YJAEIhbazfZoghf0Kx5dplQYqbs')).toBe(true);
    expect(isTonAddress('UQA5rU+pLw9339YpNf0I5YJAEIhbazfZoghf0Kx5dplQYvsp')).toBe(true);
    // Tether's USD₮ master contract.
    expect(isTonAddress('EQCxE6mUtQJKFnGfaROTKOt1lZbDiiX1kCixRv7Nw2Id_sDs')).toBe(true);
    expect(isTonAddress(`  ${FAITH} `)).toBe(true);
  });

  it('refuses a mistyped address, so money never goes where nobody can take it', () => {
    expect(isTonAddress(FAITH.replace('pLw9', 'pLw8'))).toBe(false);
    expect(isTonAddress(FAITH.slice(0, -1))).toBe(false);
    expect(isTonAddress(`${FAITH}A`)).toBe(false);
    expect(isTonAddress('')).toBe(false);
  });

  it('refuses test-network, masterchain and raw addresses', () => {
    expect(isTonAddress('0QA5rU-pLw9339YpNf0I5YJAEIhbazfZoghf0Kx5dplQYkCj')).toBe(false);
    expect(isTonAddress('Uf85rU-pLw9339YpNf0I5YJAEIhbazfZoghf0Kx5dplQYgRh')).toBe(false);
    expect(isTonAddress('0:39ad4fa92f0f7ddfd62935fd08e5824010885b6b37d9a2085fd0ac79e65950')).toBe(false);
    // A Tron (TRC20) address is not a TON address.
    expect(isTonAddress('TQn9Y2khEsLJW1ChVWFMSMeRDow5KcbLSE')).toBe(false);
  });
});

describe('crypto bodies', () => {
  it('needs a checked, valid address and at least one coin', () => {
    expect(cryptoWalletBody.safeParse({ enabled: true, address: FAITH, confirm: true }).data).toMatchObject({ usdt: true, ton: true, note: null });
    expect(cryptoWalletBody.safeParse({ enabled: true, address: FAITH }).success).toBe(false);
    expect(cryptoWalletBody.safeParse({ enabled: true, address: FAITH.replace('Y', 'Z'), confirm: true }).success).toBe(false);
    expect(cryptoWalletBody.safeParse({ enabled: true, address: FAITH, usdt: false, ton: false, confirm: true }).success).toBe(false);
  });

  it('asks which coin a crypto receipt was paid in', () => {
    expect(receiptBody.parse({ uploadId: 'u1' })).toMatchObject({ method: 'card' });
    expect(receiptBody.safeParse({ uploadId: 'u1', method: 'crypto' }).success).toBe(false);
    expect(receiptBody.parse({ uploadId: 'u1', method: 'crypto', asset: 'USDT' })).toMatchObject({ method: 'crypto', asset: 'USDT' });
    expect(receiptBody.safeParse({ uploadId: 'u1', method: 'crypto', asset: 'BTC' }).success).toBe(false);
  });
});
