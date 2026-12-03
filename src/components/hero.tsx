import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";
import { backdropUrl, posterUrl } from "@/lib/tmdb";

/** Class for a link styled like a large secondary button, for hero action rows. */
export const heroLinkClass =
  "inline-flex items-center gap-1 rounded-lg border border-line bg-surface px-4 py-2 text-sm font-medium transition hover:bg-surface-muted";

/**
 * Rounded banner with the backdrop behind `children`, or the poster enlarged and
 * blurred when there's no backdrop, under a translucent surface layer so text stays
 * readable in both themes.
 */
export function Hero({
  posterPath,
  backdropPath,
  children,
}: {
  posterPath: string | null;
  backdropPath: string | null;
  children: ReactNode;
}) {
  const backdrop = backdropUrl(backdropPath);
  const poster = posterUrl(posterPath, "w342");
  return (
    <div className="relative isolate overflow-hidden rounded-2xl border border-line bg-surface">
      <div aria-hidden="true" className="absolute inset-0 -z-10">
        {backdrop ? (
          <Image src={backdrop} alt="" fill loading="eager" className="object-cover object-top" />
        ) : (
          poster && <Image src={poster} alt="" fill loading="eager" className="scale-125 object-cover opacity-70 blur-2xl" />
        )}
        <div className={`absolute inset-0 ${backdrop ? "bg-surface/70" : "bg-surface/75"}`} />
      </div>
      {children}
    </div>
  );
}

/** "Home › Movies › Title" above a page title. */
export function Breadcrumb({ trail, current }: { trail: { href: string; label: string }[]; current: string }) {
  return (
    <nav aria-label="Breadcrumb" className="text-xs text-muted">
      <ol className="flex flex-wrap items-center gap-1.5">
        {trail.map((item) => (
          <li key={item.href} className="flex items-center gap-1.5">
            <Link href={item.href} className="hover:text-foreground">
              {item.label}
            </Link>
            <span aria-hidden="true">›</span>
          </li>
        ))}
        <li aria-current="page" className="truncate">
          {current}
        </li>
      </ol>
    </nav>
  );
}
