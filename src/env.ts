import "dotenv/config";

function need(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`missing ${name} (see .env.example)`);
  return v;
}

export const env = {
  network: process.env.HEDERA_NETWORK ?? "hedera:testnet",
  // The account that pays sellers and writes the log. Shopper's own agent account when set (see scripts/setup-agent.ts),
  // otherwise the developer account.
  buyer: () => process.env.AGENT_ACCOUNT_ID
    ? { id: need("AGENT_ACCOUNT_ID"), key: need("AGENT_PRIVATE_KEY") }
    : { id: need("BUYER_ACCOUNT_ID"), key: need("BUYER_PRIVATE_KEY") },
  agentFee: () => ({ id: need("AGENT_FEE_ACCOUNT_ID"), key: need("AGENT_FEE_PRIVATE_KEY") }),
  testFeeTinybars: process.env.TEST_FEE_TINYBARS ?? "100000000",
  // Tokens the buyer may also pay sellers in. Testnet USDC (6 decimals), capped at 0.05 USDC per payment.
  extraAssets: [{ asset: process.env.USDC_TOKEN_ID ?? "0.0.429274", maxAmountPerPayment: process.env.MAX_USDC_UNITS_PER_PAYMENT ?? "50000" }],
  // The most the buyer may pay out in any 24 hours, per asset, in the smallest unit. Default: 10 HBAR and 1 USDC.
  dailyLimits: (): Record<string, string> => ({ "0.0.0": process.env.DAILY_LIMIT_TINYBARS ?? "1000000000", [process.env.USDC_TOKEN_ID ?? "0.0.429274"]: process.env.DAILY_LIMIT_USDC_UNITS ?? "1000000" }),
  // Accounts that are ours. Money moved between them is not spending, so the daily limit does not count it.
  ownAccounts: (): string[] => [process.env.AGENT_ACCOUNT_ID, process.env.BUYER_ACCOUNT_ID, process.env.SELLER_ACCOUNT_ID, process.env.AGENT_FEE_ACCOUNT_ID, ...(process.env.OWN_ACCOUNT_IDS ?? "").split(",")].map((x) => (x ?? "").trim()).filter(Boolean),
  sellerId: () => need("SELLER_ACCOUNT_ID"),
  facilitator: () => ({ id: need("FACILITATOR_ACCOUNT_ID"), key: need("FACILITATOR_PRIVATE_KEY") }),
  sellerPort: Number(process.env.SELLER_PORT ?? 4021),
  priceTinybars: process.env.PRICE_TINYBARS ?? "1000000",
  topicId: process.env.HCS_TOPIC_ID,
};
