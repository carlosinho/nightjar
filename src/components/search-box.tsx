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
      onSubmit={(event) => {
        event.preventDefault();
        search(value);
      }}
    >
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
        className="w-full rounded-md border border-zinc-300 bg-transparent px-3 py-2 text-sm outline-none focus:border-zinc-500 dark:border-zinc-700"
      />
    </form>
  );
}
