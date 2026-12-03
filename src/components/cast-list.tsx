import Image from "next/image";
import { SectionHeading } from "@/components/section-heading";
import type { CastMember } from "@/lib/movies";
import { profileUrl } from "@/lib/tmdb";

/** "Cast" heading and a card per actor: photo (or initials), name and character. */
export function CastList({ cast }: { cast: CastMember[] }) {
  if (cast.length === 0) return null;
  return (
    <div className="space-y-4">
      <SectionHeading>Cast</SectionHeading>
      <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-5">
        {cast.map((member, index) => {
          const photo = profileUrl(member.profilePath);
          return (
            <li key={index} className="flex items-center gap-3 rounded-xl border border-line bg-surface p-3">
              <span
                aria-hidden="true"
                className="relative flex size-12 shrink-0 items-center justify-center overflow-hidden rounded-full bg-surface-muted text-xs font-semibold text-muted"
              >
                {photo ? <Image src={photo} alt="" fill className="object-cover" /> : initials(member.name)}
              </span>
              <div className="min-w-0">
                <p className="truncate text-sm font-medium">{member.name}</p>
                {member.character && <p className="truncate text-xs text-muted">{member.character}</p>}
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** "Robert Downey Jr." → "RJ": first and last word. */
function initials(name: string) {
  const words = name.split(/\s+/).filter(Boolean);
  return [words[0], words.length > 1 ? words.at(-1) : undefined].map((word) => word?.[0] ?? "").join("").toUpperCase();
}
