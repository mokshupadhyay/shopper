import { describe, expect, it } from "vitest";
import { agentRecords } from "../src/agent-profile.js";
import { KEYS } from "../src/ens.js";

describe("agent ENS records", () => {
  const r = agentRecords("x402shopper.eth", "0.0.1");
  it("uses the ENSIP-26 keys", () => {
    expect(r["agent-context"]).toContain("# Shopper");
    expect(Object.keys(r).filter((k) => k.startsWith("agent-endpoint["))).toEqual(["agent-endpoint[web]", "agent-endpoint[x402]"]);
  });
  it("every endpoint is a URL", () => {
    for (const [k, v] of Object.entries(r)) if (k.startsWith("agent-endpoint[")) expect(() => new URL(v)).not.toThrow();
  });
  it("names every record key a buyer has to read", () => {
    for (const key of Object.values(KEYS)) expect(r["agent-context"]).toContain(key);
  });
  it("names the parent and the log topic", () => {
    expect(r["agent-context"]).toContain("x402shopper.eth");
    expect(r["agent-context"]).toContain("0.0.1");
  });
});
