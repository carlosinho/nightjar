import Image from "next/image";
import { posterUrl } from "@/lib/tmdb";

/** Fills its container's width at TMDB's 2:3 poster ratio; a grey box when there's no poster. */
export function Poster({
  path,
  alt,
  size,
  eager = false,
}: {
  path: string | null;
  alt: string;
  size: "small" | "large";
  /** Set for posters likely to be above the fold. */
  eager?: boolean;
}) {
  const url = posterUrl(path, size === "small" ? "w92" : "w342");
  return (
    <div className="relative aspect-[2/3] w-full overflow-hidden rounded bg-zinc-200 dark:bg-zinc-800">
      {url && <Image src={url} alt={alt} fill loading={eager ? "eager" : "lazy"} className="object-cover" />}
    </div>
  );
}
