// Prints the readable report for one seller test that was logged to an HCS topic.
// Usage: tsx src/report-cli.ts <topicId> <sequence>
import { pathToFileURL } from "node:url";
import type { ProbeResult } from "./probe.js";
import { toMarkdown } from "./report.js";

const DEFAULT_MIRROR_URL = "https://testnet.mirrornode.hedera.com";

/** Fetches one HCS message and returns it as the seller test it claims to be. */
export async function loadTest(
  topicId: string,
  sequence: number,
  opts: { mirrorUrl?: string; fetch?: typeof fetch } = {},
): Promise<ProbeResult> {
  const mirrorUrl = opts.mirrorUrl ?? DEFAULT_MIRROR_URL;
  const f = opts.fetch ?? fetch;
  const url = `${mirrorUrl}/api/v1/topics/${topicId}/messages/${sequence}`;

  const res = await f(url);
  if (!res.ok) throw new Error(`mirror node answered ${res.status} for ${url}`);

  const body = (await res.json()) as { message?: unknown };
  const raw = typeof body.message === "string" ? Buffer.from(body.message, "base64").toString("utf8") : "";

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error(`message ${topicId}#${sequence} is not valid JSON`);
  }

  const kind = (parsed as { kind?: unknown } | null)?.kind;
  if (kind !== "seller_test") {
    throw new Error(`message ${topicId}#${sequence} is not a seller_test (kind: ${String(kind)})`);
  }
  return parsed as ProbeResult;
}

function usage(message: string): never {
  console.error(message);
  console.error("usage: tsx src/report-cli.ts <topicId> <sequence>");
  process.exit(1);
}

const isMain = process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isMain) {
  const [topicId, sequenceArg] = process.argv.slice(2);
  if (!topicId || sequenceArg === undefined) usage("missing topic id or sequence");

  const sequence = Number(sequenceArg);
  if (!/^\d+$/.test(sequenceArg) || !Number.isSafeInteger(sequence) || sequence <= 0) {
    usage(`sequence must be a positive integer, got "${sequenceArg}"`);
  }

  const result = await loadTest(topicId, sequence);
  process.stdout.write(toMarkdown(result));
}
