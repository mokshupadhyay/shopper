// Hedera Consensus Service: a public, ordered, timestamped log. Every guard decision and test result goes here,
// so anyone can check on HashScan what Shopper saw and when.
import { AccountId, Client, PrivateKey } from "@x402/hedera";
// Topic classes are not re-exported by @x402/hedera. Import them from the same SDK copy it depends on.
import { TopicCreateTransaction, TopicMessageSubmitTransaction } from "@hiero-ledger/sdk";
import { env } from "./env.js";

function operator(): { client: Client; key: PrivateKey } {
  const b = env.buyer();
  const key = PrivateKey.fromStringECDSA(b.key);
  return { client: Client.forTestnet().setOperator(AccountId.fromString(b.id), key), key };
}

/** Creates the topic with a submit key, so only Shopper can write to its own log. */
export async function createTopic(memo = "Shopper: x402 guard decisions and seller test results"): Promise<string> {
  const { client, key } = operator();
  try {
    const tx = await new TopicCreateTransaction().setTopicMemo(memo).setSubmitKey(key.publicKey).execute(client);
    return (await tx.getReceipt(client)).topicId!.toString();
  } finally { client.close(); }
}

export async function logToTopic(topicId: string, message: object): Promise<{ sequence: string; txId: string }> {
  const { client } = operator();
  try {
    const tx = await new TopicMessageSubmitTransaction().setTopicId(topicId).setMessage(JSON.stringify(message)).execute(client);
    const receipt = await tx.getReceipt(client);
    return { sequence: receipt.topicSequenceNumber!.toString(), txId: tx.transactionId.toString() };
  } finally { client.close(); }
}

if (process.argv[2] === "create") {
  console.log(`HCS_TOPIC_ID=${await createTopic()}  (add this line to .env)`);
}
