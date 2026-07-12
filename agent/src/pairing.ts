import { randomBytes, timingSafeEqual } from "node:crypto";

export function createToken(): string {
  return randomBytes(16).toString("hex");
}

export function verifyToken(expected: string, presented: string | null): boolean {
  if (!presented) return false;
  const a = Buffer.from(expected);
  const b = Buffer.from(presented);
  // timingSafeEqual demands equal length; a length mismatch is already a reject
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}
