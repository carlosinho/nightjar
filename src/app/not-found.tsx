import Link from "next/link";

export default function NotFound() {
  return (
    <section className="space-y-3">
      <h1 className="text-xl font-semibold">Not found</h1>
      <p className="text-sm text-zinc-500 dark:text-zinc-400">This page doesn&apos;t exist, or the show or movie isn&apos;t on your watchlist.</p>
      <Link href="/" className="text-sm underline">
        Back to the dashboard
      </Link>
    </section>
  );
}
