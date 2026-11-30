import { describe, expect, it, beforeAll } from "vitest";
import { hashPassword, verifyPassword } from "@/lib/auth/password";
import { base32Decode, base32Encode, generateTotpSecret, totpAt, verifyTotp } from "@/lib/auth/totp";
import { createSessionToken, isValidSession, safeNext } from "@/lib/auth/session";
import { clearFailures, isLockedOut, recordFailure } from "@/lib/auth/rate-limit";

describe("password", () => {
  it("verifies the right password and rejects others", async () => {
    const hash = await hashPassword("correct horse battery");
    expect(hash.startsWith("scrypt:")).toBe(true);
    expect(hash).not.toContain("$");
    expect(await verifyPassword("correct horse battery", hash)).toBe(true);
    expect(await verifyPassword("correct horse batterY", hash)).toBe(false);
    expect(await verifyPassword("", hash)).toBe(false);
  });

  it("rejects malformed stored hashes instead of throwing", async () => {
    expect(await verifyPassword("x", "")).toBe(false);
    expect(await verifyPassword("x", "bcrypt:1:2:3:a:b")).toBe(false);
    expect(await verifyPassword("x", "scrypt:abc:8:1:a:b")).toBe(false);
  });
});

describe("totp", () => {
  it("matches the RFC 6238 SHA-1 test vectors", () => {
    // RFC secret "12345678901234567890" (ASCII); 8-digit vectors truncated to 6 digits.
    const secret = base32Encode(Buffer.from("12345678901234567890"));
    expect(totpAt(secret, 59_000)).toBe("287082");
    expect(totpAt(secret, 1111111109_000)).toBe("081804");
    expect(totpAt(secret, 1234567890_000)).toBe("005924");
    expect(totpAt(secret, 2000000000_000)).toBe("279037");
  });

  it("round-trips base32", () => {
    const buf = Buffer.from([0, 1, 2, 250, 255, 128, 7]);
    expect(base32Decode(base32Encode(buf))).toEqual(buf);
  });

  it("accepts the current code and ±30 s drift, rejects older codes", () => {
    const secret = generateTotpSecret();
    const now = 1_800_000_000_000;
    expect(verifyTotp(secret, totpAt(secret, now), now)).toBe(true);
    expect(verifyTotp(secret, totpAt(secret, now - 30_000), now)).toBe(true);
    expect(verifyTotp(secret, totpAt(secret, now + 30_000), now)).toBe(true);
    expect(verifyTotp(secret, totpAt(secret, now - 120_000), now)).toBe(false);
    expect(verifyTotp(secret, "abc123", now)).toBe(false);
    expect(verifyTotp(secret, "", now)).toBe(false);
  });
});

describe("session", () => {
  beforeAll(() => {
    process.env.SESSION_SECRET = "test-secret-that-is-definitely-long-enough-1234";
  });

  it("issues tokens that verify, and rejects tampering or a rotated secret", async () => {
    const token = await createSessionToken();
    expect(await isValidSession(token)).toBe(true);
    expect(await isValidSession(token.slice(0, -2) + "xx")).toBe(false);
    expect(await isValidSession(undefined)).toBe(false);
    process.env.SESSION_SECRET = "a-completely-different-secret-value-9876543210";
    expect(await isValidSession(token)).toBe(false);
  });

  it("only allows same-site relative redirects", () => {
    expect(safeNext("/dashboard")).toBe("/dashboard");
    expect(safeNext("/dashboard?x=1")).toBe("/dashboard?x=1");
    expect(safeNext("https://evil.com")).toBe("/dashboard");
    expect(safeNext("//evil.com")).toBe("/dashboard");
    expect(safeNext("/\\evil.com")).toBe("/dashboard");
    expect(safeNext(undefined)).toBe("/dashboard");
  });
});

describe("rate limit", () => {
  it("locks an IP out after 5 failures and releases after the window", () => {
    const ip = "203.0.113.9";
    const t = 1_000_000;
    clearFailures(ip);
    for (let i = 0; i < 4; i++) recordFailure(ip, t);
    expect(isLockedOut(ip, t)).toBe(false);
    recordFailure(ip, t);
    expect(isLockedOut(ip, t)).toBe(true);
    expect(isLockedOut(ip, t + 16 * 60 * 1000)).toBe(false);
  });
});
