import { createHash, timingSafeEqual } from "node:crypto";
import type { NextRequest } from "next/server";

/**
 * Anonymous request identity for quota enforcement. No accounts: a visitor is
 * a long-lived httpOnly cookie, with a hashed client IP as a secondary key so
 * clearing the cookie doesn't fully reset the limit.
 */

export const VISITOR_COOKIE = "pd_vid";
const VISITOR_COOKIE_MAX_AGE = 60 * 60 * 24 * 400; // ~13 months

export interface ResolvedVisitor {
  visitorId: string;
  /** True when a fresh id was minted and the cookie must be set on the response. */
  isNew: boolean;
}

export function resolveVisitor(req: NextRequest): ResolvedVisitor {
  const existing = req.cookies.get(VISITOR_COOKIE)?.value;
  if (existing && /^[a-f0-9-]{16,64}$/i.test(existing)) {
    return { visitorId: existing, isNew: false };
  }
  return { visitorId: crypto.randomUUID(), isNew: true };
}

export const visitorCookieOptions = {
  httpOnly: true,
  sameSite: "lax" as const,
  secure: true,
  path: "/",
  maxAge: VISITOR_COOKIE_MAX_AGE,
};

/** Hash the client IP (salted) so raw addresses are never stored. */
export function hashIp(req: NextRequest): string {
  const forwarded = req.headers.get("x-forwarded-for") ?? "";
  const ip = forwarded.split(",")[0].trim() || "unknown";
  const salt = process.env.QUOTA_IP_SALT ?? "prepdeck";
  return createHash("sha256").update(`${salt}:${ip}`).digest("hex").slice(0, 32);
}

/** Constant-time comparison of the supplied passcode against OWNER_PASSCODE. */
export function isOwner(req: NextRequest): boolean {
  const expected = process.env.OWNER_PASSCODE;
  if (!expected) return false; // owner bypass disabled unless configured
  const provided = req.headers.get("x-prepdeck-owner") ?? "";
  const expectedBuf = Buffer.from(expected);
  const providedBuf = Buffer.from(provided);
  if (expectedBuf.length !== providedBuf.length) return false;
  return timingSafeEqual(expectedBuf, providedBuf);
}
