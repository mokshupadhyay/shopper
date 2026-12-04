// Usage: npm run probe -- <seller url> [--post '<json body>']
// Tests one x402 seller with real testnet payments and logs the result to HCS.
import { mirrorNodeUrlForNetwork } from "@x402/hedera";
import { createBuyer, fileLedger } from "./buyer.js";
import { env } from "./env.js";
import { mirrorFetcher } from "./guard.js";
import { logToTopic } from "./hcs.js";
import { probeSeller } from "./probe.js";

const url = process.argv[2];
if (!url) throw new Error("usage: npm run probe -- <seller url> [--post '<json body>']");
const post = process.argv.indexOf("--post"), body = post > 0 ? process.argv[post + 1] : undefined;
if (body !== undefined) JSON.parse(body); // fail early on a typo, before any payment
const b = env.buyer();
const buyer = createBuyer({ accountId: b.id, privateKey: b.key, network: env.network, ledger: fileLedger(), salt: "probe", extraAssets: env.extraAssets });
const result = await probeSeller(url, { buyer, fetchTx: mirrorFetcher(mirrorNodeUrlForNetwork(env.network)), network: env.network }, body === undefined ? {} : { body });
console.log(JSON.stringify(result, null, 1));
// Our own fixture sellers say so on /health. That label travels with the result, so they are never shown as real sellers.
const fixture = await fetch(new URL("/health", url)).then((r) => r.json()).then((j: { fixture?: boolean }) => j.fixture === true).catch(() => false);
if (env.topicId) {
  const r = await logToTopic(env.topicId, { kind: "seller_test", fixture, ...result });
  console.log(`logged to HCS topic ${env.topicId} #${r.sequence}`);
}
