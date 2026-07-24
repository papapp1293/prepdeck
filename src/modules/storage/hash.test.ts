import { describe, expect, it } from "vitest";
import { buildManifest, sha256 } from "./hash";

describe("sha256", () => {
  it("produces the known digest for 'abc'", async () => {
    expect(await sha256("abc")).toBe(
      "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
    );
  });

  it("is deterministic and collision-distinct for different inputs", async () => {
    expect(await sha256("hello")).toBe(await sha256("hello"));
    expect(await sha256("hello")).not.toBe(await sha256("hello!"));
  });
});

describe("buildManifest", () => {
  it("maps each path to its content hash, deduping identical contents", async () => {
    const manifest = await buildManifest({
      "a.ts": "same content",
      "b.ts": "same content",
      "c.ts": "different",
    });
    expect(manifest["a.ts"]).toBe(manifest["b.ts"]);
    expect(manifest["a.ts"]).not.toBe(manifest["c.ts"]);
    expect(Object.keys(manifest)).toHaveLength(3);
  });
});
