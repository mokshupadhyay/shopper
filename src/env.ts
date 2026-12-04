import "dotenv/config";

function need(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`missing ${name} (see .env.example)`);
  return v;
}

export const env = {
  network: process.env.HEDERA_NETWORK ?? "hedera:testnet",
  buyer: () => ({ id: need("BUYER_ACCOUNT_ID"), key: need("BUYER_PRIVATE_KEY") }),
  sellerId: () => need("SELLER_ACCOUNT_ID"),
  facilitator: () => ({ id: need("FACILITATOR_ACCOUNT_ID"), key: need("FACILITATOR_PRIVATE_KEY") }),
  sellerPort: Number(process.env.SELLER_PORT ?? 4021),
  priceTinybars: process.env.PRICE_TINYBARS ?? "1000000",
  topicId: process.env.HCS_TOPIC_ID,
};
