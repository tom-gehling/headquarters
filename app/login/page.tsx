import type { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { SESSION_COOKIE, isValidSession, safeNext } from "@/lib/auth/session";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Sign in · HQ" };

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const { next } = await searchParams;
  const destination = safeNext(next);

  if (await isValidSession((await cookies()).get(SESSION_COOKIE)?.value)) {
    redirect(destination);
  }

  return (
    <main className="flex min-h-dvh items-center justify-center px-4">
      <div className="w-full max-w-sm rounded-xl border border-line bg-surface p-8 shadow-sm">
        <p className="text-sm text-muted">tomgehling.com</p>
        <h1 className="mb-6 text-2xl font-semibold text-ink">HQ</h1>
        <LoginForm next={destination} needsCode={Boolean(process.env.OWNER_TOTP_SECRET)} />
      </div>
    </main>
  );
}
