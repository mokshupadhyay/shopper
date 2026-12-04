// One-time: creates the Sepolia wallet that owns Shopper's ENSv2 names. Test ETH only.
// The key is written to .env and never printed; only the address is shown, so it can be funded from a faucet.
import "dotenv/config";
import { readFileSync, writeFileSync } from "node:fs";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";

if (process.env.ENS_PRIVATE_KEY) {
  console.log(`ENS wallet already set: ${privateKeyToAccount(process.env.ENS_PRIVATE_KEY as `0x${string}`).address}`);
  process.exit(0);
}
const key = generatePrivateKey();
const address = privateKeyToAccount(key).address;
const env = readFileSync(".env", "utf8").replace(/\n*$/, "\n");
writeFileSync(".env", `${env}ENS_ADDRESS=${address}\nENS_PRIVATE_KEY=${key}\n`);
console.log(`ENS wallet created: ${address} (key written to .env, not shown)`);
