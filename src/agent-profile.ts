// The agent's own ENS records. Keys follow ENSIP-26 (agent-context, agent-endpoint[<protocol>]) plus the usual profile keys.
// "x402" is not one of ENSIP-26's listed protocols (mcp, a2a, web); the ENSIP allows other values, and this agent is reached by a paid HTTP call.
export const BOARD_URL = "https://shopper-board-pink.vercel.app";
export const SERVICE_URL = "https://shopper-service-xi.vercel.app";

export function agentRecords(parent: string, topicId: string): Record<string, string> {
  const context = [
    "# Shopper",
    "",
    "I test x402 sellers on Hedera testnet as a paying customer and publish what happened.",
    "",
    "## What I check",
    "I pay a seller, ask again with the same Idempotency-Key and a fresh payment, and count the settled payments on the Hedera mirror node.",
    "One payment means retry-safe. Two means a retry is charged twice.",
    "",
    "## How to use me",
    `- Buy a test: GET ${SERVICE_URL}/test?url=<seller url> (x402, 1 HBAR, Hedera testnet). GET endpoints only.`,
    `- Read results: ${BOARD_URL}`,
    `- Every test is logged on Hedera Consensus Service topic ${topicId}.`,
    "",
    "## How to read a result from ENS",
    `Each tested seller gets a subname of ${parent} on Sepolia (ENSv2) that expires after 24 hours.`,
    "Text records: shopper.retry-safe (yes, no, unknown), shopper.delivered, shopper.tested-at, shopper.seller, shopper.hcs, shopper.status.",
    "Check the name is still registered before trusting its records: an expired or revoked name can still return old text.",
    "Pay only if the name is registered, not expired, not revoked, delivered is true and retry-safe is yes.",
  ].join("\n");
  return {
    description: "Tests x402 sellers on Hedera testnet for double charges on a retry and publishes each result as an expiring ENSv2 subname.",
    url: BOARD_URL,
    "agent-context": context,
    "agent-endpoint[web]": BOARD_URL,
    "agent-endpoint[x402]": `${SERVICE_URL}/test`,
  };
}
