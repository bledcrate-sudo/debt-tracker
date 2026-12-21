import { describe, expect, it } from "vitest";
import { mobileToken } from "./mobile-auth";

describe("mobileToken", () => {
  const tok = "dm_" + "ab12".repeat(16);
  it("reads the app's bearer token", () => {
    expect(mobileToken(`Bearer ${tok}`)).toBe(tok);
  });
  it("ignores widget / notification device keys (no dm_ prefix)", () => {
    expect(mobileToken("Bearer " + "ab12".repeat(16))).toBeNull();
  });
  it("rejects missing, short or odd tokens", () => {
    expect(mobileToken(null)).toBeNull();
    expect(mobileToken("")).toBeNull();
    expect(mobileToken("Bearer dm_abc")).toBeNull();
    expect(mobileToken(`Basic ${tok}`)).toBeNull();
    expect(mobileToken(`Bearer ${tok}x`)).toBeNull();
  });
});
