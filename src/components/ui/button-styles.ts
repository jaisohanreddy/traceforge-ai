const base =
  "inline-flex items-center justify-center gap-2 rounded-lg text-sm font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50";

export const buttonStyles = {
  primary: `${base} bg-accent px-4 py-2.5 text-accent-ink hover:bg-accent-hover disabled:hover:bg-accent`,
  secondary: `${base} border border-line-strong bg-raised px-4 py-2.5 text-fg hover:bg-hover`,
  ghost: `${base} px-3 py-2 text-fg-2 hover:bg-hover hover:text-fg`,
} as const;
