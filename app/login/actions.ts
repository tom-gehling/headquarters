"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { verifyPassword } from "@/lib/auth/password";
import { verifyTotp } from "@/lib/auth/totp";
import {
  SESSION_COOKIE,
  createSessionToken,
  safeNext,
  sessionCookieOptions,
} from "@/lib/auth/session";
import { clearFailures, isLockedOut, recordFailure } from "@/lib/auth/rate-limit";

export type LoginState = { error?: string };

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function login(_prev: LoginState, formData: FormData): Promise<LoginState> {
  const h = await headers();
  const ip = h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || "unknown";

  if (isLockedOut(ip)) {
    return { error: "Too many attempts. Try again in 15 minutes." };
  }

  const password = String(formData.get("password") ?? "");
  const code = String(formData.get("code") ?? "");
  const hash = process.env.OWNER_PASSWORD_HASH;
  const totpSecret = process.env.OWNER_TOTP_SECRET;

  if (!hash) {
    return { error: "Login isn't set up yet: OWNER_PASSWORD_HASH is missing." };
  }

  const passwordOk = password.length > 0 && (await verifyPassword(password, hash));
  const codeOk = totpSecret ? verifyTotp(totpSecret, code) : true;

  if (!passwordOk || !codeOk) {
    recordFailure(ip);
    await sleep(1000);
    // Same message either way, so a guesser can't tell which part was wrong.
    return { error: totpSecret ? "Wrong password or code." : "Wrong password." };
  }

  clearFailures(ip);
  (await cookies()).set(SESSION_COOKIE, await createSessionToken(), sessionCookieOptions);
  redirect(safeNext(String(formData.get("next") ?? "")));
}

export async function logout(): Promise<void> {
  (await cookies()).delete(SESSION_COOKIE);
  redirect("/login");
}
