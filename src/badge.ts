// A small README badge for one seller test result.
// Pure: no network, no files, no dependencies. Everything inserted into the SVG is XML-escaped.
import type { RetrySafe } from "./probe.js";

const COLORS = { yes: "#0b6b43", no: "#b0241c", unknown: "#7a5a00", expired: "#5f6b63" } as const;
const LABELS = { yes: "retry-safe", no: "charges twice", unknown: "unknown", expired: "expired" } as const;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"] as const;

type Verdict = keyof typeof COLORS;

const LEFT_W = 104;
const RIGHT_W = 140;
const W = LEFT_W + RIGHT_W;
const H = 28;
const DARK = "#3d444d";

function escapeXml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function parseDate(s: unknown): Date | null {
  if (typeof s !== "string") return null;
  const ms = Date.parse(s);
  return Number.isFinite(ms) ? new Date(ms) : null;
}

function verdictOf(retrySafe: RetrySafe, expired: boolean | undefined): Verdict {
  if (expired === true) return "expired"; // an expired result overrides whatever it said before
  return retrySafe === "yes" ? "yes" : retrySafe === "no" ? "no" : "unknown";
}

/** A complete, self-contained SVG badge. */
export function badgeSvg(input: { retrySafe: RetrySafe; testedAt: string; expired?: boolean }): string {
  const verdict = verdictOf(input.retrySafe, input.expired);
  const label = LABELS[verdict];
  const color = COLORS[verdict];

  const d = parseDate(input.testedAt);
  const shortDate = d === null ? null : `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
  const longDate = d === null ? null : `${shortDate} ${d.getUTCFullYear()}`;

  const rightText = shortDate === null ? label : `${label} \u00b7 ${shortDate}`;
  const title = `x402 retry test: ${label}${longDate === null ? "" : `, tested ${longDate}`} by Shopper`;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${escapeXml(title)}">
  <title>${escapeXml(title)}</title>
  <rect width="${W}" height="${H}" rx="4" fill="${DARK}"/>
  <rect x="${LEFT_W - 4}" y="0" width="${RIGHT_W + 4}" height="${H}" rx="4" fill="${color}"/>
  <rect x="0" y="0" width="${LEFT_W}" height="${H}" rx="4" fill="${DARK}"/>
  <g fill="#ffffff" font-family="Verdana, DejaVu Sans, sans-serif" font-size="11" text-anchor="middle">
    <text x="${LEFT_W / 2}" y="18">x402 retry test</text>
    <text x="${LEFT_W + RIGHT_W / 2}" y="18">${escapeXml(rightText)}</text>
  </g>
</svg>
`;
}
