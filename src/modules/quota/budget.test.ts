import { describe, expect, it } from "vitest";
import {
  checkBudget,
  recordUsage,
  type QuotaConfig,
  type QuotaContext,
} from "./budget";
import { MemoryQuotaStore } from "./store";

const config: QuotaConfig = {
  enabled: true,
  monthlyUsdCap: 100,
  perVisitorRequests: 3,
  perIpRequests: 5,
};

const visitor = (id: string): QuotaContext => ({
  visitorId: id,
  ipHash: `ip-${id}`,
  isOwner: false,
});

// Big usage so cost math is easy: 1M output on sonnet-5 = $15/call.
const bigUsage = { output_tokens: 1_000_000 };

describe("per-visitor request limit", () => {
  it("allows up to the cap, then blocks with a visitor-limit reason", async () => {
    const store = new MemoryQuotaStore();
    const ctx = visitor("alice");

    for (let i = 0; i < config.perVisitorRequests; i++) {
      const decision = await checkBudget(ctx, config, store);
      expect(decision.allowed).toBe(true);
      expect(decision.remainingVisitor).toBe(config.perVisitorRequests - i);
      await recordUsage(ctx, "claude-sonnet-5", {}, config, store);
    }

    const blocked = await checkBudget(ctx, config, store);
    expect(blocked.allowed).toBe(false);
    expect(blocked.reason).toBe("visitor-limit");
  });

  it("tracks visitors independently", async () => {
    const store = new MemoryQuotaStore();
    for (let i = 0; i < config.perVisitorRequests; i++) {
      await recordUsage(visitor("alice"), "claude-sonnet-5", {}, config, store);
    }
    // Bob is unaffected by Alice exhausting her quota.
    expect((await checkBudget(visitor("bob"), config, store)).allowed).toBe(true);
  });
});

describe("global spend cap", () => {
  it("blocks everyone once cumulative cost reaches the cap", async () => {
    const store = new MemoryQuotaStore();
    const cfg: QuotaConfig = { ...config, monthlyUsdCap: 30, perVisitorRequests: 100 };
    // Two $15 calls reach exactly $30.
    await recordUsage(visitor("a"), "claude-sonnet-5", bigUsage, cfg, store);
    await recordUsage(visitor("b"), "claude-sonnet-5", bigUsage, cfg, store);

    const denied = await checkBudget(visitor("c"), cfg, store);
    expect(denied.allowed).toBe(false);
    expect(denied.reason).toBe("global-cap");
  });

  it("binds the owner too — the cap protects against a runaway bill", async () => {
    const store = new MemoryQuotaStore();
    const cfg: QuotaConfig = { ...config, monthlyUsdCap: 15 };
    await recordUsage(visitor("a"), "claude-sonnet-5", bigUsage, cfg, store);

    const owner: QuotaContext = { visitorId: "owner", ipHash: "ip", isOwner: true };
    const decision = await checkBudget(owner, cfg, store);
    expect(decision.allowed).toBe(false);
    expect(decision.reason).toBe("global-cap");
  });
});

describe("owner bypass", () => {
  it("lifts per-visitor limits while under the global cap", async () => {
    const store = new MemoryQuotaStore();
    const owner: QuotaContext = { visitorId: "owner", ipHash: "ip", isOwner: true };
    // Far beyond perVisitorRequests, still allowed.
    for (let i = 0; i < config.perVisitorRequests + 5; i++) {
      const decision = await checkBudget(owner, config, store);
      expect(decision.allowed).toBe(true);
      await recordUsage(owner, "claude-sonnet-5", {}, config, store);
    }
  });

  it("does not consume per-visitor counters for the owner", async () => {
    const store = new MemoryQuotaStore();
    const owner: QuotaContext = { visitorId: "shared", ipHash: "ip", isOwner: true };
    await recordUsage(owner, "claude-sonnet-5", {}, config, store);
    expect(await store.getCount("v:shared:" + new Date().toISOString().slice(0, 7))).toBe(0);
  });
});

describe("disabled quota", () => {
  it("always allows when disabled", async () => {
    const store = new MemoryQuotaStore();
    const cfg: QuotaConfig = { ...config, enabled: false };
    for (let i = 0; i < 100; i++) {
      expect((await checkBudget(visitor("x"), cfg, store)).allowed).toBe(true);
    }
  });
});
