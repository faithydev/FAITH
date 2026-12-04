-- How a receipt was paid: "card" (a card or bank transfer) or "crypto" (FAITH's own TON wallet),
-- and for crypto, what the payer was asked to send (for example "9.69 USDT"), so staff know what
-- to look for in the wallet.
ALTER TABLE "PaymentReceipt" ADD COLUMN "method" TEXT NOT NULL DEFAULT 'card',
ADD COLUMN "quote" TEXT;

-- Pro costs 125,000 soum a month: the founder's price, 2026-12-04. Stored in tiyin. Only the
-- seeded dollar price is replaced; a price already set in soum in the admin console stays.
UPDATE "SubscriptionPlan"
SET "monthlyMinor" = 12500000, "yearlyMinor" = NULL, "currency" = 'UZS', "updatedAt" = CURRENT_TIMESTAMP
WHERE "key" = 'pro' AND "currency" = 'USD';
