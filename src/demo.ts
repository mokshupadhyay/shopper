// The first proof, against the fixture seller (start it with `npm run seller`):
//   1. An unguarded buyer pays, "loses" the answer, retries and pays a second time.
//   2. A guarded buyer pays, "loses" the answer, retries: the guard finds the first payment on Hedera and does not pay.
// The lost answer is simulated on the buyer side by throwing the first response away. Both sellers and buyers are ours.
import { rmSync } from "node:fs";
import { createBuyer, fileLedger } from "./buyer.js";
import { env } from "./env.js";
import { logToTopic } from "./hcs.js";

const url = `http://localhost:${env.sellerPort}/quote?symbol=HBAR&run=${Date.now()}`;
const link = (tx?: string) => (tx ? `https://hashscan.io/testnet/transaction/${tx}` : "(no payment)");
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const b = env.buyer();
rmSync(".guard-ledger.json", { force: true });
const buyer = createBuyer({ accountId: b.id, privateKey: b.key, network: env.network, ledger: fileLedger(), salt: "demo" });
const log = async (m: object) => {
  if (!env.topicId) return;
  const r = await logToTopic(env.topicId, { v: 1, at: new Date().toISOString(), ...m });
  console.log(`   logged to HCS topic ${env.topicId} #${r.sequence}`);
};

console.log("1) Unguarded buyer");
const a1 = await buyer.pay(url + "&who=unguarded");
console.log(`   first payment:  ${a1.res.status}  ${link(a1.txId)}`);
console.log("   (answer lost; the client retries)");
const a2 = await buyer.pay(url + "&who=unguarded");
console.log(`   second payment: ${a2.res.status}  ${link(a2.txId)}   <- paid twice for one request`);
await log({ kind: "unguarded_retry", payments: [a1.txId, a2.txId] });

console.log("2) Guarded buyer");
const g1 = await buyer.payGuarded(url + "&who=guarded");
console.log(`   first payment:  ${g1.res?.status}  ${link(g1.txId)}`);
console.log("   (answer lost; the client retries)");
const t0 = Date.now();
let g2 = await buyer.payGuarded(url + "&who=guarded");
// The mirror node needs a few seconds to show a new transaction. "wait" is the guard saying so.
while (g2.verdict.action === "wait" && Date.now() - t0 < 60_000) { await sleep(2000); g2 = await buyer.payGuarded(url + "&who=guarded"); }
console.log(`   guard says: ${g2.verdict.action} after ${((Date.now() - t0) / 1000).toFixed(1)} s`, g2.verdict.action === "paid" ? `(settled at ${g2.verdict.consensusTimestamp}, no second payment)` : "");
await log({ kind: "guarded_retry", firstPayment: g1.txId, verdict: g2.verdict.action, secondPayment: g2.txId ?? null });
