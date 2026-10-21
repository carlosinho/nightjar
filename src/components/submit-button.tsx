"use client";

import type { ReactNode } from "react";
import { useFormStatus } from "react-dom";

const variants = {
  primary: "bg-zinc-900 text-white hover:bg-zinc-700 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-300",
  secondary:
    "border border-zinc-300 text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800",
  quiet: "text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100",
};

/** Submit button for a Server Action form; disabled while the action runs. */
export function SubmitButton({
  children,
  variant = "secondary",
  label,
}: {
  children: ReactNode;
  variant?: keyof typeof variants;
  label?: string;
}) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      aria-label={label}
      className={`whitespace-nowrap rounded-md px-2.5 py-1 text-xs font-medium disabled:opacity-50 ${variants[variant]}`}
    >
      {children}
    </button>
  );
}
