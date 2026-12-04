import { randomUUID } from 'node:crypto';
import { hmacHex, safeEqual } from '../core/crypto';
import { env } from '../core/env';

export type CreatePaymentInput = {
  paymentId: string;
  amountMinor: bigint;
  currency: string;
  description: string;
};

export type CreatedPayment = { providerRef: string; redirectUrl: string };

export type NormalizedEvent = {
  eventId: string;
  type: 'payment.succeeded' | 'payment.failed';
  providerRef: string;
  amountMinor: bigint;
  currency: string;
  failureCode?: string;
};

export type ProviderCapabilities = {
  /** Whether this adapter can move real money right now. */
  live: boolean;
  label: string;
  splitPayments: boolean;
  refunds: boolean;
  payouts: boolean;
};

/**
 * Every payment partner sits behind this contract. Nothing here assumes a provider can split
 * marketplace funds or pay out across borders; capabilities are declared per adapter.
 */
export interface PaymentProvider {
  readonly name: string;
  capabilities(): ProviderCapabilities;
  createPayment(input: CreatePaymentInput): Promise<CreatedPayment>;
  /** Verifies the signature over the raw body and normalises the event. Throws if invalid. */
  parseWebhook(rawBody: Buffer, headers: Record<string, string | string[] | undefined>): NormalizedEvent;
  refund(input: { providerRef: string; amountMinor: bigint; currency: string; refundId: string }): Promise<{ status: 'succeeded' | 'failed' }>;
}

/** Development simulator. It moves no money and is refused at boot in production. */
export class MockPaymentProvider implements PaymentProvider {
  readonly name = 'mock';

  capabilities(): ProviderCapabilities {
    return { live: false, label: 'Development simulator', splitPayments: false, refunds: true, payouts: false };
  }

  async createPayment(input: CreatePaymentInput): Promise<CreatedPayment> {
    return { providerRef: `mock_${randomUUID()}`, redirectUrl: `/checkout/simulator/${input.paymentId}` };
  }

  static sign(rawBody: string): string {
    return hmacHex(env.MOCK_PAYMENT_WEBHOOK_SECRET, rawBody);
  }

  parseWebhook(rawBody: Buffer, headers: Record<string, string | string[] | undefined>): NormalizedEvent {
    const given = headers['x-faith-mock-signature'];
    if (typeof given !== 'string' || !safeEqual(given, hmacHex(env.MOCK_PAYMENT_WEBHOOK_SECRET, rawBody))) {
      throw new Error('invalid signature');
    }
    const e = JSON.parse(rawBody.toString('utf8')) as Omit<NormalizedEvent, 'amountMinor'> & { amountMinor: string };
    return { ...e, amountMinor: BigInt(e.amountMinor) };
  }

  async refund() {
    return { status: 'succeeded' as const };
  }
}

/**
 * Direct transfer to the seller's own card or company account, with no payment partner between.
 * The buyer pays, uploads the receipt, and the seller confirms that the money arrived; only that
 * confirmation settles the order. FAITH never holds the money, so there is no webhook to accept,
 * and a refund is the seller returning the money themselves when they approve it.
 */
export class ReceiptProvider implements PaymentProvider {
  readonly name = 'receipt';

  capabilities(): ProviderCapabilities {
    return { live: true, label: 'Direct transfer to the seller, confirmed by receipt', splitPayments: false, refunds: true, payouts: false };
  }

  async createPayment(input: CreatePaymentInput): Promise<CreatedPayment> {
    return { providerRef: `rcpt_${randomUUID()}`, redirectUrl: `/checkout/receipt/${input.paymentId}` };
  }

  parseWebhook(): NormalizedEvent {
    throw new Error('receipt payments have no webhook');
  }

  async refund() {
    return { status: 'succeeded' as const };
  }
}

/**
 * Transfer to FAITH's own card, for money that belongs to the platform first (Pro, and courses and
 * products FAITH sells on a seller's behalf). The payer uploads the receipt and FAITH's staff
 * confirm it; the seller's share then waits in their balance until they withdraw it.
 */
export class TransferProvider implements PaymentProvider {
  readonly name = 'transfer';

  capabilities(): ProviderCapabilities {
    return { live: true, label: 'Transfer to FAITH, confirmed by receipt', splitPayments: false, refunds: true, payouts: true };
  }

  async createPayment(input: CreatePaymentInput): Promise<CreatedPayment> {
    return { providerRef: `trf_${randomUUID()}`, redirectUrl: `/checkout/receipt/${input.paymentId}` };
  }

  parseWebhook(): NormalizedEvent {
    throw new Error('transfer payments have no webhook');
  }

  /** FAITH sends the money back itself, by the same card, once the refund is approved. */
  async refund() {
    return { status: 'succeeded' as const };
  }
}

/**
 * Placeholder for a partner FAITH has no verified integration with. It declares itself not
 * live and refuses every operation, so a misconfiguration can never look like a real charge.
 */
export class DisabledProvider implements PaymentProvider {
  constructor(readonly name: string, private readonly configured: boolean) {}

  capabilities(): ProviderCapabilities {
    return {
      live: false,
      label: this.configured
        ? 'Credentials present; adapter not yet verified with the provider'
        : 'Not configured',
      splitPayments: false, refunds: false, payouts: false,
    };
  }
  createPayment(): Promise<CreatedPayment> {
    throw new Error(`${this.name} is disabled until its adapter is implemented and verified`);
  }
  parseWebhook(): NormalizedEvent {
    throw new Error(`${this.name} is disabled`);
  }
  refund(): Promise<{ status: 'failed' }> {
    throw new Error(`${this.name} is disabled`);
  }
}

export function buildProviders(): Map<string, PaymentProvider> {
  const providers: PaymentProvider[] = [
    new DisabledProvider('click', !!(env.CLICK_MERCHANT_ID && env.CLICK_SECRET_KEY)),
    new DisabledProvider('payme', !!(env.PAYME_MERCHANT_ID && env.PAYME_SECRET_KEY)),
    new DisabledProvider('stripe', !!env.STRIPE_SECRET_KEY),
    new ReceiptProvider(),
    new TransferProvider(),
  ];
  if (env.PAYMENT_PROVIDER === 'mock' && env.ALLOW_MOCK_PAYMENTS) providers.push(new MockPaymentProvider());
  return new Map(providers.map((p) => [p.name, p]));
}
