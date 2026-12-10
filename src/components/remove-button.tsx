"use client";

import { useId, useRef } from "react";
import { useFormStatus } from "react-dom";

/**
 * Trash-can button for a Server Action form that removes `name` from the watchlist.
 * Opens a confirmation dialog; only its Remove button submits the form, so nothing
 * is removed by a click that lands before the page is interactive.
 */
export function RemoveButton({
  name,
  labelled = false,
}: {
  name: string;
  /** Icon plus "Remove from watchlist", low-key, for the bottom of a movie or show page. */
  labelled?: boolean;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const { pending } = useFormStatus();
  const close = () => dialog.current?.close();

  return (
    <>
      <button
        type="button"
        disabled={pending}
        aria-label={labelled ? undefined : `Remove ${name}`}
        title={labelled ? undefined : "Remove from watchlist"}
        onClick={() => dialog.current?.showModal()}
        className={`text-muted disabled:opacity-50 ${
          labelled
            ? "flex items-center gap-2 text-xs hover:text-red-600 dark:hover:text-red-400"
            : "rounded-md p-1 hover:bg-surface-muted hover:text-foreground"
        }`}
      >
        <svg
          viewBox="0 0 24 24"
          aria-hidden="true"
          className="size-4 fill-none stroke-current stroke-2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6M10 11v6M14 11v6" />
        </svg>
        {labelled && "Remove from watchlist"}
      </button>
      {/* Inside the form, so its Remove button submits it. Cancel comes first so it gets the initial focus. */}
      <dialog
        ref={dialog}
        aria-labelledby={titleId}
        className="m-auto w-80 max-w-[calc(100%-2rem)] rounded-xl border border-line bg-surface p-5 text-foreground shadow-xl backdrop:bg-black/60"
      >
        <h2 id={titleId} className="text-base font-semibold">
          Remove {name}?
        </h2>
        <p className="mt-2 text-sm text-muted">
          It leaves your watchlist. Your watch history is kept, so adding it again restores it.
        </p>
        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={close}
            className="rounded-md border border-line px-3 py-1.5 text-sm font-medium hover:bg-surface-muted"
          >
            Cancel
          </button>
          <button
            type="submit"
            onClick={close}
            className="rounded-md bg-red-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-red-700 dark:bg-red-500 dark:hover:bg-red-600"
          >
            Remove
          </button>
        </div>
      </dialog>
    </>
  );
}
