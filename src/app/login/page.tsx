import { Suspense } from "react";
import { SubmitButton } from "@/components/submit-button";
import { safeNextPath } from "@/lib/auth";
import { login } from "./actions";

export default function LoginPage({ searchParams }: PageProps<"/login">) {
  return (
    <section className="mx-auto max-w-sm space-y-6 py-10">
      <h1 className="text-3xl font-bold tracking-tight">Sign in</h1>
      <Suspense fallback={null}>
        <LoginForm searchParams={searchParams} />
      </Suspense>
    </section>
  );
}

async function LoginForm({ searchParams }: Pick<PageProps<"/login">, "searchParams">) {
  const { next, error } = await searchParams;
  return (
    <form action={login.bind(null, safeNextPath(next))} className="space-y-4">
      <label className="block space-y-1.5 text-sm">
        <span className="font-medium">Password</span>
        <input
          type="password"
          name="password"
          required
          autoFocus
          autoComplete="current-password"
          className="w-full rounded-xl border border-line bg-surface px-3 py-2.5 text-sm outline-none transition focus:border-accent focus:ring-2 focus:ring-accent/20"
        />
      </label>
      {error && <p className="text-sm text-red-600 dark:text-red-400">Wrong password.</p>}
      <SubmitButton variant="primary" size="large">
        Sign in
      </SubmitButton>
    </form>
  );
}
