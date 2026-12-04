// What a customer runs to buy one seller test from Shopper:
//   npm run request-test -- <shopper service url> <seller url>
// Pays the test fee from CUSTOMER_ACCOUNT_ID / CUSTOMER_PRIVATE_KEY (falls back to BUYER_* in .env).
import "dotenv/config";
import { createBuyer } from "./buyer.js";

const [service, seller] = process.argv.slice(2);
if (!service || !seller) throw new Error("usage: npm run request-test -- <shopper service url> <seller url>");
const id = process.env.CUSTOMER_ACCOUNT_ID ?? process.env.BUYER_ACCOUNT_ID, key = process.env.CUSTOMER_PRIVATE_KEY ?? process.env.BUYER_PRIVATE_KEY;
if (!id || !key) throw new Error("set CUSTOMER_ACCOUNT_ID and CUSTOMER_PRIVATE_KEY (a Hedera testnet ECDSA account)");
const customer = createBuyer({ accountId: id, privateKey: key, network: process.env.HEDERA_NETWORK ?? "hedera:testnet",
  ledger: { get: () => [], add: () => {} }, salt: "customer", maxTinybarsPerPayment: "200000000" });
const { res, txId } = await customer.pay(`${service.replace(/\/$/, "")}/test?url=${encodeURIComponent(seller)}`);
console.log(`paid from ${id}: ${txId ?? "(no payment)"}  ->  HTTP ${res.status}`);
console.log(JSON.stringify(await res.json(), null, 1));
