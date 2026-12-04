// One-time: lets the agent account hold testnet USDC, so it can test sellers that charge in USDC.
// A Hedera account cannot receive a token until it is associated with it.
import "dotenv/config";
import { AccountId, Client, PrivateKey, TokenAssociateTransaction } from "@hiero-ledger/sdk";

const id = process.env.AGENT_ACCOUNT_ID, key = process.env.AGENT_PRIVATE_KEY;
if (!id || !key) throw new Error("run npm run setup:agent first");
if ((process.env.HEDERA_NETWORK ?? "hedera:testnet") !== "hedera:testnet") throw new Error("testnet only");
const token = process.env.USDC_TOKEN_ID ?? "0.0.429274";

const held = (await (await fetch(`https://testnet.mirrornode.hedera.com/api/v1/accounts/${id}/tokens?token.id=${token}`)).json()) as { tokens?: unknown[] };
if (held.tokens?.length) { console.log(`${id} is already associated with ${token}`); process.exit(0); }

const client = Client.forTestnet().setOperator(AccountId.fromString(id), PrivateKey.fromStringECDSA(key));
const tx = await new TokenAssociateTransaction().setAccountId(id).setTokenIds([token]).execute(client);
console.log(`${id} associated with ${token}: ${(await tx.getReceipt(client)).status.toString()} (${tx.transactionId.toString()})`);
client.close();
