import Image from "next/image";
import type { ReactNode } from "react";
import { posterUrl } from "@/lib/tmdb";

/**
 * Fills its container's width at TMDB's 2:3 poster ratio; a grey box when there's no poster.
 * Zooms slightly when an ancestor with `group/card` is hovered. `children` are overlays
 * (badges, progress), positioned by the caller inside the poster box.
 */
export function Poster({
  path,
  alt,
  size,
  eager = false,
  children,
}: {
  path: string | null;
  alt: string;
  size: "small" | "large";
  /** Set for posters likely to be above the fold. */
  eager?: boolean;
  children?: ReactNode;
}) {
  const url = posterUrl(path, size === "small" ? "w92" : "w342");
  return (
    <div className="relative aspect-[2/3] w-full overflow-hidden rounded-lg bg-surface-muted ring-1 ring-line transition group-hover/card:ring-accent/60">
      {url && (
        <Image
          src={url}
          alt={alt}
          fill
          loading={eager ? "eager" : "lazy"}
          className="object-cover transition duration-300 group-hover/card:scale-105"
        />
      )}
      {children}
    </div>
  );
}
