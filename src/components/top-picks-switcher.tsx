"use client";

import { useState, type ReactNode } from "react";
import { SectionHeading } from "@/components/section-heading";

export type TopPicksOption = { id: string; label: string; row: ReactNode };

/**
 * Heading for the Top rows, which are rendered on the server. With more than one list the
 * heading itself is the dropdown, so it reads as something to change. Starts on the list the
 * server picked at random, so server and client agree. A choice that disappears after a
 * `refresh()` falls back to that list.
 */
export function TopPicksSwitcher({ options, initialId }: { options: TopPicksOption[]; initialId: string }) {
  const [selectedId, setSelectedId] = useState(initialId);
  const current =
    options.find((option) => option.id === selectedId) ?? options.find((option) => option.id === initialId) ?? options[0];

  return (
    <div className="space-y-4">
      <SectionHeading>
        {options.length > 1 ? (
          <select
            aria-label="Top list"
            value={current.id}
            onChange={(e) => setSelectedId(e.target.value)}
            className="max-w-full cursor-pointer rounded-lg border border-line bg-surface py-1 pl-2 pr-1 hover:bg-surface-muted [&>option]:bg-surface [&>option]:text-base [&>option]:font-normal [&>option]:text-foreground"
          >
            {options.map((option) => (
              <option key={option.id} value={option.id}>
                {option.label}
              </option>
            ))}
          </select>
        ) : (
          current.label
        )}
      </SectionHeading>
      {current.row}
    </div>
  );
}
