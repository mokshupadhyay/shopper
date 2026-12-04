import { describe, expect, it } from "vitest";
import { badgeSvg } from "../src/badge.js";
import type { RetrySafe } from "../src/probe.js";

const testedAt = "2026-12-04T09:00:00.000Z";
const badge = (over: Partial<{ retrySafe: RetrySafe; testedAt: string; expired: boolean }> = {}): string =>
  badgeSvg({ retrySafe: "yes", testedAt, ...over });

describe("badgeSvg: verdicts", () => {
  it("retry-safe: green and named plainly", () => {
    const svg = badge({ retrySafe: "yes" });
    expect(svg).toContain("retry-safe");
    expect(svg).toContain("#0b6b43");
    expect(svg).not.toContain("charges twice");
    expect(svg).not.toContain("#b0241c");
  });

  it("charges twice: red", () => {
    const svg = badge({ retrySafe: "no" });
    expect(svg).toContain("charges twice");
    expect(svg).toContain("#b0241c");
    expect(svg).not.toContain("#0b6b43");
  });

  it("unknown: amber", () => {
    const svg = badge({ retrySafe: "unknown" });
    expect(svg).toContain("unknown");
    expect(svg).toContain("#7a5a00");
  });

  it("expired wins over every other verdict", () => {
    const svg = badge({ retrySafe: "no", expired: true });
    expect(svg).toContain("expired");
    expect(svg).toContain("#5f6b63");
    expect(svg).not.toContain("charges twice");
    expect(svg).not.toContain("#b0241c");
  });

  it("expired wins over an otherwise good record", () => {
    expect(badge({ retrySafe: "yes", expired: true })).toContain(">expired");
  });
});

describe("badgeSvg: date and title", () => {
  it("prints the test date as D Mon in UTC", () => {
    const svg = badge({ testedAt: "2026-12-04T23:30:00.000Z" }); // local time could be 5 Dec; UTC is 4 Dec
    expect(svg).toContain("4 Dec");
    expect(svg).not.toContain("5 Dec");
  });

  it("puts the full sentence in the title, with the year", () => {
    expect(badge({ testedAt: "2026-12-04T09:00:00.000Z" })).toContain(
      "<title>x402 retry test: retry-safe, tested 4 Dec 2026 by Shopper</title>",
    );
  });

  it("leaves the date out when testedAt is not a valid date", () => {
    const svg = badge({ testedAt: "not a date" });
    expect(svg).not.toContain("Dec");
    expect(svg).not.toContain("tested");
    expect(svg).not.toContain("NaN");
    expect(svg).not.toContain("Invalid");
    expect(svg).toContain("<title>x402 retry test: retry-safe by Shopper</title>");
  });
});

describe("badgeSvg: shape and safety", () => {
  it("is a self-contained SVG with a namespace", () => {
    const svg = badge();
    expect(svg.startsWith("<svg")).toBe(true);
    expect(svg).toContain('xmlns="http://www.w3.org/2000/svg"');
    expect(svg).toContain("</svg>");
  });

  it("is about 250 x 28", () => {
    expect(badge()).toContain('width="244" height="28"');
  });

  it("never emits a script tag", () => {
    for (const retrySafe of ["yes", "no", "unknown"] as const) {
      for (const expired of [false, true]) {
        expect(badge({ retrySafe, expired })).not.toContain("<script");
      }
    }
  });

  it("escapes text it did not choose itself", () => {
    const svg = badgeSvg({ retrySafe: "<script>alert(1)</script>" as unknown as RetrySafe, testedAt });
    expect(svg).not.toContain("<script");
    expect(svg).toContain("unknown"); // an unrecognised verdict is not trusted, it reads as unknown
  });
});
