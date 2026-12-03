import Link from "next/link";

export default function NotFound() {
  return (
    <section className="space-y-3">
      <h1 className="text-3xl font-bold tracking-tight">Not found</h1>
      <p className="text-sm text-muted">This page doesn&apos;t exist, or the show or movie isn&apos;t on your watchlist.</p>
      <Link href="/" className="text-sm text-accent underline">
        Back to the dashboard
      </Link>
    </section>
  );
}
