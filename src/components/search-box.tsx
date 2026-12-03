"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

const DEBOUNCE_MS = 400;

/**
 * Keeps the query in the URL (?q=), which the page reads to render results.
 * Searches on Enter, or once typing pauses.
 */
export function SearchBox({ initialQuery, placeholder }: { initialQuery: string; placeholder: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const [value, setValue] = useState(initialQuery);
  const [focused, setFocused] = useState(false);
  const [syncedQuery, setSyncedQuery] = useState(initialQuery);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  // Next keeps hidden pages mounted, so coming back to this page can bring a different
  // ?q= than the box holds. Follow the URL, except while the user is typing.
  if (initialQuery !== syncedQuery && !focused) {
    setSyncedQuery(initialQuery);
    setValue(initialQuery);
  }

  useEffect(() => () => clearTimeout(timer.current), []);

  function search(input: string) {
    clearTimeout(timer.current);
    const query = input.trim();
    if (query === initialQuery.trim()) return;
    router.replace(query ? `${pathname}?q=${encodeURIComponent(query)}` : pathname, { scroll: false });
  }

  return (
    <form
      role="search"
      className="relative"
      onSubmit={(event) => {
        event.preventDefault();
        search(value);
      }}
    >
      <svg
        viewBox="0 0 24 24"
        aria-hidden="true"
        className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 fill-none stroke-current stroke-2 text-muted"
        strokeLinecap="round"
      >
        <circle cx="11" cy="11" r="7" />
        <path d="m20 20-3.5-3.5" />
      </svg>
      <input
        type="search"
        value={value}
        placeholder={placeholder}
        aria-label={placeholder}
        autoComplete="off"
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        onChange={(event) => {
          const next = event.target.value;
          setValue(next);
          clearTimeout(timer.current);
          timer.current = setTimeout(() => search(next), DEBOUNCE_MS);
        }}
        className="w-full rounded-xl border border-line bg-surface py-2.5 pl-10 pr-3 text-sm outline-none transition placeholder:text-muted focus:border-accent focus:ring-2 focus:ring-accent/20"
      />
    </form>
  );
}
