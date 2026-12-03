"use client";

import type { ReactNode } from "react";
import { useFormStatus } from "react-dom";

const variants = {
  primary: "bg-accent text-background hover:bg-accent/80",
  secondary: "border border-line bg-surface hover:bg-surface-muted",
  quiet: "text-muted hover:text-foreground",
};

const sizes = {
  small: "rounded-md px-2.5 py-1 text-xs",
  large: "rounded-lg px-4 py-2 text-sm",
};

/** Submit button for a Server Action form; disabled while the action runs. */
export function SubmitButton({
  children,
  variant = "secondary",
  size = "small",
  label,
  pressed,
}: {
  children: ReactNode;
  variant?: keyof typeof variants;
  size?: keyof typeof sizes;
  label?: string;
  /** For toggles: sets aria-pressed. */
  pressed?: boolean;
}) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      aria-label={label}
      aria-pressed={pressed}
      className={`whitespace-nowrap font-medium transition disabled:opacity-50 ${sizes[size]} ${variants[variant]}`}
    >
      {children}
    </button>
  );
}
