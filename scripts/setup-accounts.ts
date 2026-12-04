// One-time setup: creates the fixture seller and facilitator accounts on Hedera TESTNET from the buyer account,
// and writes their ids and the facilitator key into .env. Keys are never printed.
import "dotenv/config";
import { readFileSync, writeFileSync } from "node:fs";
import { AccountCreateTransaction, AccountId, Client, Hbar, PrivateKey } from "@hiero-ledger/sdk";

const id = process.env.BUYER_ACCOUNT_ID, keyHex = process.env.BUYER_PRIVATE_KEY;
if (!id || !keyHex) throw new Error("fill BUYER_ACCOUNT_ID and BUYER_PRIVATE_KEY in .env first");
if ((process.env.HEDERA_NETWORK ?? "hedera:testnet") !== "hedera:testnet") throw new Error("testnet only");
if (/^0\.0\.\d+$/.test(process.env.SELLER_ACCOUNT_ID ?? "") && /^0\.0\.\d+$/.test(process.env.FACILITATOR_ACCOUNT_ID ?? "")) {
  console.log("seller and facilitator accounts already set; nothing to do"); process.exit(0);
}

const client = Client.forTestnet().setOperator(AccountId.fromString(id), PrivateKey.fromStringECDSA(keyHex));
async function create(initialHbar: number): Promise<{ id: string; key: PrivateKey }> {
  const key = PrivateKey.generateECDSA();
  const tx = await new AccountCreateTransaction().setECDSAKeyWithAlias(key.publicKey).setInitialBalance(new Hbar(initialHbar)).execute(client);
  return { id: (await tx.getReceipt(client)).accountId!.toString(), key };
}
// The seller only receives. The facilitator pays network fees for the buyer's transfers, so it needs a balance.
const seller = await create(1);
const facilitator = await create(20);
client.close();

const set = (text: string, name: string, value: string) =>
  new RegExp(`^${name}=.*$`, "m").test(text) ? text.replace(new RegExp(`^${name}=.*$`, "m"), `${name}=${value}`) : `${text}\n${name}=${value}\n`;
let env = readFileSync(".env", "utf8");
env = set(env, "SELLER_ACCOUNT_ID", seller.id);
env = set(env, "SELLER_PRIVATE_KEY", seller.key.toStringRaw());
env = set(env, "FACILITATOR_ACCOUNT_ID", facilitator.id);
env = set(env, "FACILITATOR_PRIVATE_KEY", facilitator.key.toStringRaw());
writeFileSync(".env", env);
console.log(`fixture seller ${seller.id}, facilitator ${facilitator.id} (keys written to .env, not shown)`);
