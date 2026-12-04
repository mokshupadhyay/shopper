// Usage: npm run probe -- <seller url>     Tests one x402 seller with real testnet payments and logs the result to HCS.
import { mirrorNodeUrlForNetwork } from "@x402/hedera";
import { createBuyer, fileLedger } from "./buyer.js";
import { env } from "./env.js";
import { mirrorFetcher } from "./guard.js";
import { logToTopic } from "./hcs.js";
import { probeSeller } from "./probe.js";

const url = process.argv[2];
if (!url) throw new Error("usage: npm run probe -- <seller url>");
const b = env.buyer();
const buyer = createBuyer({ accountId: b.id, privateKey: b.key, network: env.network, ledger: fileLedger(), salt: "probe" });
const result = await probeSeller(url, { buyer, fetchTx: mirrorFetcher(mirrorNodeUrlForNetwork(env.network)) });
console.log(JSON.stringify(result, null, 1));
if (env.topicId) {
  const r = await logToTopic(env.topicId, { kind: "seller_test", ...result });
  console.log(`logged to HCS topic ${env.topicId} #${r.sequence}`);
}
