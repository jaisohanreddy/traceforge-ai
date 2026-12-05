"use client";

import { useState } from "react";
import { buttonStyles } from "@/components/ui/button-styles";
import { ArrowRightIcon } from "@/components/ui/Icons";
import { stagger } from "@/components/ui/motion";

const EXIT_MS = 180;

/** Four service lanes with event markers: a quiet visual of what the product does. */
const LANES = [
  { y: 12, marks: [28, 96, 188, 262] },
  { y: 30, marks: [54, 150, 214] },
  { y: 48, marks: [18, 122, 176, 244, 290] },
  { y: 66, marks: [72, 198] },
] as const;
const CORRELATED_X = 188;

function TraceMotif() {
  return (
    <svg viewBox="0 0 320 78" className="h-auto w-64 sm:w-80" aria-hidden="true" focusable="false">
      {LANES.map((lane, index) => (
        <g key={lane.y} className="reveal" style={stagger(index)}>
          <line x1="0" x2="320" y1={lane.y} y2={lane.y} stroke="var(--color-line)" strokeWidth="1" />
          {lane.marks.map((x) => (
            <circle
              key={x}
              cx={x}
              cy={lane.y}
              r={Math.abs(x - CORRELATED_X) < 30 ? 3 : 2}
              fill={Math.abs(x - CORRELATED_X) < 30 ? "var(--color-accent)" : "var(--color-fg-muted)"}
            />
          ))}
        </g>
      ))}
      <rect x={CORRELATED_X - 30} y="2" width="60" height="74" rx="4" fill="none" stroke="var(--color-accent)" strokeOpacity="0.35" strokeDasharray="2 3" className="reveal" style={stagger(5)} />
    </svg>
  );
}

export function WelcomeScreen({ onStart }: { onStart: () => void }) {
  const [leaving, setLeaving] = useState(false);

  function start() {
    if (leaving) return;
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
    if (reduced) {
      onStart();
      return;
    }
    setLeaving(true);
    window.setTimeout(onStart, EXIT_MS);
  }

  return (
    <div
      className={`mx-auto flex min-h-dvh max-w-3xl flex-col items-center justify-center px-6 py-16 text-center transition-[opacity,transform] duration-200 ease-out ${
        leaving ? "-translate-y-1 opacity-0" : ""
      }`}
    >
      <TraceMotif />
      <h1
        id="welcome-title"
        tabIndex={-1}
        className="reveal mt-10 text-4xl font-semibold tracking-[-0.02em] text-fg outline-none sm:text-6xl"
        style={stagger(2)}
      >
        TRACEFORGE <span className="text-fg-muted">AI</span>
      </h1>
      <p className="reveal mt-4 text-lg text-fg-2 sm:text-xl" style={stagger(3)}>
        From noisy logs to actionable intelligence.
      </p>
      <p className="reveal mt-3 max-w-md text-sm leading-relaxed text-fg-muted" style={stagger(4)}>
        Upload logs and runbooks to get a cited incident report, analysed by a rule-based engine entirely in your browser.
      </p>
      <button
        type="button"
        onClick={start}
        className={`${buttonStyles.primaryLarge} reveal group mt-10`}
        style={stagger(5)}
      >
        Get started
        <ArrowRightIcon className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-0.5" />
      </button>
    </div>
  );
}
