import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { SESSION_COOKIE, isValidSession } from "./session";

/**
 * Checked in every protected page and action as well as in the proxy,
 * so a proxy bypass alone never exposes data.
 */
export async function requireOwner(nextPath = "/dashboard"): Promise<void> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!(await isValidSession(token))) {
    redirect(`/login?next=${encodeURIComponent(nextPath)}`);
  }
}
