/**
 * Best-effort brute-force brake: 5 failed logins per IP per 15 minutes, per server instance.
 * Serverless instances don't share memory, so this slows an attacker rather than stopping one;
 * the slow scrypt hash, the 1 s failure delay and the authenticator code do the real work.
 */
const WINDOW_MS = 15 * 60 * 1000;
const MAX_FAILURES = 5;
const failures = new Map<string, { count: number; resetAt: number }>();

export function isLockedOut(ip: string, now = Date.now()): boolean {
  const entry = failures.get(ip);
  if (!entry) return false;
  if (now > entry.resetAt) {
    failures.delete(ip);
    return false;
  }
  return entry.count >= MAX_FAILURES;
}

export function recordFailure(ip: string, now = Date.now()): void {
  const entry = failures.get(ip);
  if (!entry || now > entry.resetAt) {
    failures.set(ip, { count: 1, resetAt: now + WINDOW_MS });
  } else {
    entry.count += 1;
  }
}

export function clearFailures(ip: string): void {
  failures.delete(ip);
}
