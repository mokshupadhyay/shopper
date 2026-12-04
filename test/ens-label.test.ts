import { describe, expect, it } from "vitest";
import { sellerLabel } from "../src/ens.js";

describe("sellerLabel", () => {
  it("keeps host and path, without the known TLD", () => {
    expect(sellerLabel("https://spread-agent.vercel.app/signal/regime")).toBe("spread-agent-signal-regime");
  });

  it("works for a URL with no path", () => {
    expect(sellerLabel("https://Example.com")).toBe("example");
  });

  it("ignores the query string", () => {
    expect(sellerLabel("https://spread-agent.vercel.app/signal/regime?ref=Twitter&utm_source=x")).toBe(
      "spread-agent-signal-regime",
    );
  });

  it("lowers uppercase letters", () => {
    expect(sellerLabel("https://Spread-Agent.Vercel.App/Signal/Regime")).toBe("spread-agent-signal-regime");
  });

  it("collapses repeated symbols to one hyphen", () => {
    expect(sellerLabel("https://spread-agent.vercel.app//a///b---c")).toBe("spread-agent-a-b-c");
  });

  it("has no leading or trailing hyphen", () => {
    const label = sellerLabel("https://spread-agent.vercel.app/--payout--/");
    expect(label).toBe("spread-agent-payout");
    expect(label.startsWith("-")).toBe(false);
    expect(label.endsWith("-")).toBe(false);
  });

  it("cuts a very long URL to at most 60 characters", () => {
    const label = sellerLabel(`https://spread-agent.vercel.app/${"a".repeat(200)}`);
    expect(label.length).toBeLessThanOrEqual(60);
    expect(label.length).toBe(60);
    expect(label.startsWith("spread-agent-a")).toBe(true);
    expect(label.endsWith("-")).toBe(false);
  });

  it("does not cut a long label on a trailing hyphen", () => {
    // 59 chars then a hyphen at position 60: the sliced result must not end with "-".
    const label = sellerLabel(`https://spread-agent.vercel.app/${"b".repeat(46)}-${"c".repeat(40)}`);
    expect(label.length).toBeLessThanOrEqual(60);
    expect(label.endsWith("-")).toBe(false);
  });

  it("throws for something that is not a URL", () => {
    expect(() => sellerLabel("not a url")).toThrow();
  });
});
