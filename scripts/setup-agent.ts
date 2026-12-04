// One-time setup of Shopper's own Hedera TESTNET identity, separate from the developer's portal account:
//   AGENT        the agent's account: pays sellers during tests, receives test fees, writes the HCS log
//   AGENT_FEE    the fee payer the agent's own x402 endpoint uses to settle incoming payments
// Funded from the account in BUYER_ACCOUNT_ID. Keys are written to .env and never printed.
import "dotenv/config";
import { readFileSync, writeFileSync } from "node:fs";
import { AccountCreateTransaction, AccountId, Client, Hbar, PrivateKey, TopicCreateTransaction } from "@hiero-ledger/sdk";

const funderId = process.env.BUYER_ACCOUNT_ID, funderKey = process.env.BUYER_PRIVATE_KEY;
if (!funderId || !funderKey) throw new Error("fill BUYER_ACCOUNT_ID and BUYER_PRIVATE_KEY in .env first");
if ((process.env.HEDERA_NETWORK ?? "hedera:testnet") !== "hedera:testnet") throw new Error("testnet only");
if (process.env.AGENT_ACCOUNT_ID) { console.log(`agent already set (${process.env.AGENT_ACCOUNT_ID}); nothing to do`); process.exit(0); }

const funder = Client.forTestnet().setOperator(AccountId.fromString(funderId), PrivateKey.fromStringECDSA(funderKey));
async function create(hbar: number) {
  const key = PrivateKey.generateECDSA();
  const tx = await new AccountCreateTransaction().setECDSAKeyWithAlias(key.publicKey).setInitialBalance(new Hbar(hbar)).execute(funder);
  return { id: (await tx.getReceipt(funder)).accountId!.toString(), key };
}
const agent = await create(150);
const fee = await create(30);
funder.close();

// The log topic belongs to the agent: only its key can write.
const asAgent = Client.forTestnet().setOperator(AccountId.fromString(agent.id), agent.key);
const t = await new TopicCreateTransaction().setTopicMemo("Shopper: x402 seller tests and guard decisions").setSubmitKey(agent.key.publicKey).execute(asAgent);
const topicId = (await t.getReceipt(asAgent)).topicId!.toString();
asAgent.close();

const set = (text: string, name: string, value: string) =>
  new RegExp(`^${name}=.*$`, "m").test(text) ? text.replace(new RegExp(`^${name}=.*$`, "m"), `${name}=${value}`) : `${text.replace(/\n*$/, "\n")}${name}=${value}\n`;
let env = readFileSync(".env", "utf8");
for (const [k, v] of [["AGENT_ACCOUNT_ID", agent.id], ["AGENT_PRIVATE_KEY", agent.key.toStringRaw()], ["AGENT_FEE_ACCOUNT_ID", fee.id],
  ["AGENT_FEE_PRIVATE_KEY", fee.key.toStringRaw()], ["HCS_TOPIC_ID", topicId]] as const) env = set(env, k, v);
writeFileSync(".env", env);
console.log(`agent ${agent.id}, agent fee payer ${fee.id}, topic ${topicId} (keys written to .env, not shown)`);
