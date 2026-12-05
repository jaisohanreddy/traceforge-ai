import type { ReactNode } from "react";

/** Small label marking where a statement comes from (Detected, Inferred, AI). */
export function Tag({ children }: { children: ReactNode }) {
  return (
    <span className="rounded border border-line-strong/50 px-1.5 py-px text-[0.6875rem] font-medium tracking-wide text-fg-2 uppercase">
      {children}
    </span>
  );
}

export function Disclosure({ summary, children }: { summary: ReactNode; children: ReactNode }) {
  return (
    <details className="disclosure group">
      <summary className="inline-flex items-center gap-1.5 rounded py-1 text-sm text-fg-2 hover:text-fg">
        <span aria-hidden="true" className="inline-block transition-transform duration-200 group-open:rotate-90">›</span>
        {summary}
      </summary>
      <div className="pt-3">{children}</div>
    </details>
  );
}
