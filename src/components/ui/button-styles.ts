const base =
  "inline-flex items-center justify-center gap-2 rounded-lg font-medium transition-[background-color,color,border-color,transform] duration-150 active:translate-y-px disabled:cursor-not-allowed disabled:opacity-45 disabled:active:translate-y-0";

/** Shared button treatments: flat fills and fine borders, never glows. */
export const buttonStyles = {
  primary: `${base} bg-accent px-4 py-2.5 text-sm text-accent-ink hover:bg-accent-hover disabled:hover:bg-accent`,
  primaryLarge: `${base} bg-accent px-6 py-3 text-[0.9375rem] text-accent-ink hover:bg-accent-hover disabled:hover:bg-accent`,
  secondary: `${base} border border-line-strong/60 bg-raised px-4 py-2.5 text-sm text-fg hover:border-line-strong hover:bg-hover`,
  ghost: `${base} px-3 py-2 text-sm text-fg-2 hover:bg-hover hover:text-fg`,
  icon: `${base} h-8 w-8 shrink-0 text-fg-muted hover:bg-hover hover:text-fg`,
} as const;
