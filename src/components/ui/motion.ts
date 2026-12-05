import type { CSSProperties } from "react";

/** Position in a staggered `.reveal` entrance (see globals.css). */
export function stagger(index: number): CSSProperties {
  return { "--i": index } as CSSProperties;
}
