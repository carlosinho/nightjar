import { MAX_STARS } from "@/lib/user-ratings";

/**
 * The user's own rating as a row of stars, each a submit button: clicking the 4th saves
 * 4 stars, clicking the current one clears it. `action` takes the new stars (or null).
 * Each is as tall as a large button (h-9), so the row lines up with it. Hovering lights the
 * stars up to the pointer with CSS only, so this stays a Server Component: the DOM runs
 * 5 → 1 in a reversed row, which makes the lower stars the later siblings that `peer-hover`
 * reaches.
 */
export function StarRating({
  stars,
  action,
  title,
}: {
  stars: number | null;
  action: (stars: number | null) => Promise<void>;
  title: string;
}) {
  const values = Array.from({ length: MAX_STARS }, (_, i) => MAX_STARS - i);
  return (
    <div
      role="group"
      aria-label={stars ? `Your rating for ${title}: ${stars} out of ${MAX_STARS}` : `Rate ${title}`}
      title={stars ? `Your rating: ${stars}/${MAX_STARS}` : "Your rating"}
      className="group/stars flex flex-row-reverse"
    >
      {values.map((value) => {
        const current = value === stars;
        return (
          <form
            key={value}
            action={action.bind(null, current ? null : value)}
            className={`peer flex transition-colors group-hover/stars:text-muted/40 hover:text-accent! peer-hover:text-accent! ${
              stars !== null && value <= stars ? "text-accent" : "text-muted/40"
            }`}
          >
            <button
              type="submit"
              aria-label={current ? `Clear your rating (${value} out of ${MAX_STARS})` : `Rate ${value} out of ${MAX_STARS}`}
              aria-pressed={current}
              className="flex h-9 items-center px-0.5"
            >
              {/* An SVG rather than "★": the glyph's position in its line box varies by font, so it sat off-centre. */}
              <svg viewBox="0 0 24 24" aria-hidden="true" className="size-6 fill-current">
                <path d="M12 2.5l2.94 5.96 6.56.95-4.75 4.63 1.12 6.54L12 17.5l-5.87 3.08 1.12-6.54L2.5 9.41l6.56-.95z" />
              </svg>
            </button>
          </form>
        );
      })}
    </div>
  );
}
