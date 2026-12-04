// Turns one seller test result into something a seller can read.
// Pure functions: no network, no files, no dependencies beyond the shared result type.
import type { ProbeResult } from "./probe.js";

/** One plain-English verdict for a seller. */
export function summarize(r: ProbeResult): string {
  const head = r.delivered ? "Delivered after payment." : "Nothing was delivered.";
  const base = `${head} Retry-safe: ${r.retrySafe}.`;
  if (r.retrySafe === "no") {
    const n = r.payments.length;
    return `${base} A repeated request was charged twice (${n} settled ${n === 1 ? "payment" : "payments"}).`;
  }
  if (r.retrySafe === "yes") return `${base} A repeated request was served again without a second charge.`;
  return base; // unknown: nothing more is safe to claim
}

function yesNo(b: boolean): string {
  return b ? "yes" : "no";
}

/** Tinybars to HBAR, without floating-point rounding. */
function formatHbar(tinybars: string): string | null {
  let n: bigint;
  try {
    n = BigInt(tinybars);
  } catch {
    return null;
  }
  const negative = n < 0n;
  const abs = negative ? -n : n;
  const unit = 100_000_000n;
  const whole = abs / unit;
  const frac = (abs % unit).toString().padStart(8, "0").replace(/0+$/, "");
  return `${negative ? "-" : ""}${whole}${frac ? `.${frac}` : ""} HBAR`;
}

function priceText(r: ProbeResult): string {
  const q = r.quote;
  if (!q) return "not quoted";
  if (q.asset === "0.0.0") return formatHbar(q.amount) ?? `${q.amount} tinybars`;
  return `${q.amount} (asset ${q.asset})`;
}

/** A small Markdown report, with payments linked on HashScan. */
export function toMarkdown(r: ProbeResult, opts?: { network?: "testnet" | "mainnet" }): string {
  const network = opts?.network ?? "testnet";
  const lines: string[] = [];

  lines.push(`# Seller test: ${r.seller}`, "");
  lines.push(`Tested ${r.testedAt}.`, "");
  lines.push(summarize(r), "");

  lines.push("| Check | Result |", "|---|---|");
  lines.push(`| Delivered | ${yesNo(r.delivered)} |`);
  lines.push(`| Retry-safe | ${r.retrySafe} |`);
  lines.push(`| Idempotency advertised | ${yesNo(r.idempotencyAdvertised)} |`);
  lines.push(`| Price | ${priceText(r)} |`);
  lines.push(`| Price changed on retry | ${yesNo(r.priceChangedOnRetry)} |`);
  lines.push(`| Latency | ${r.latencyMs === null ? "not measured" : `${r.latencyMs} ms`} |`, "");

  lines.push("## Settled payments", "");
  if (r.payments.length === 0) {
    lines.push("No settled payments.");
  } else {
    for (const txId of r.payments) {
      lines.push(`- [${txId}](https://hashscan.io/${network}/transaction/${txId})`);
    }
  }

  if (r.notes.length > 0) {
    lines.push("", "## Notes", "");
    for (const note of r.notes) lines.push(`- ${note}`);
  }

  return `${lines.join("\n")}\n`;
}
