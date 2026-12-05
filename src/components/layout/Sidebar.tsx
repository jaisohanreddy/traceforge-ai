"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  IncidentPulseIcon,
  LayersOutlineIcon,
  LogFileIcon,
  OverviewIcon,
  RunbookIcon,
} from "@/components/ui/Icons";
import { useWorkspace } from "@/context/WorkspaceContext";
import { NAV_ITEMS, type NavItemId } from "./NavigationItems";

interface SidebarProps {
  onNavigate?: () => void;
}

const ICONS: Record<NavItemId, typeof OverviewIcon> = {
  overview: OverviewIcon,
  incidents: IncidentPulseIcon,
  logs: LogFileIcon,
  runbooks: RunbookIcon,
};

export function Sidebar({ onNavigate }: SidebarProps) {
  const pathname = usePathname();
  const { logFiles, runbooks, incidents } = useWorkspace();

  const counts: Record<NavItemId, number | null> = {
    overview: null,
    incidents: incidents.length,
    logs: logFiles.length,
    runbooks: runbooks.length,
  };

  return (
    <div className="flex h-full flex-col justify-between bg-[var(--bg-sidebar)] px-3.5 py-5">
      <div className="space-y-6">
        {/* Brand Identity */}
        <div className="px-2">
          <Link
            href="/"
            onClick={onNavigate}
            className="group flex items-center gap-2.5 rounded-lg py-1 focus-visible:outline-none"
          >
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[var(--border-hairline)] bg-white text-[var(--text-primary)] shadow-[0_1px_2px_rgba(29,29,31,0.04)]">
              <LayersOutlineIcon className="h-4 w-4" />
            </span>
            <div className="min-w-0">
              <span className="block text-[13px] font-semibold tracking-[0.04em] text-[var(--text-primary)]">
                TRACEFORGE AI
              </span>
              <span className="block truncate text-[11px] text-[var(--text-muted)]">
                Incident Triage Engine
              </span>
            </div>
          </Link>
        </div>

        {/* Navigation */}
        <nav aria-label="Workspace navigation">
          <p className="mb-2 px-2 text-[11px] font-medium tracking-[0.04em] text-[var(--text-muted)] uppercase">
            Workspace
          </p>
          <ul className="space-y-1">
            {NAV_ITEMS.map((item) => {
              const Icon = ICONS[item.id];
              const isActive =
                item.href === "/"
                  ? pathname === "/"
                  : pathname.startsWith(item.href);
              const count = counts[item.id];

              return (
                <li key={item.id}>
                  <Link
                    href={item.href}
                    onClick={onNavigate}
                    aria-current={isActive ? "page" : undefined}
                    className={`flex items-center justify-between rounded-lg px-2.5 py-2 text-[13px] font-medium transition-colors duration-150 ${
                      isActive
                        ? "border border-[var(--border-hairline)] bg-white text-[var(--text-primary)] shadow-[0_1px_2px_rgba(29,29,31,0.04)]"
                        : "border border-transparent text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                    }`}
                  >
                    <span className="flex items-center gap-2.5">
                      <Icon
                        className={`h-4 w-4 shrink-0 ${
                          isActive
                            ? "text-[var(--text-primary)]"
                            : "text-[var(--text-muted)]"
                        }`}
                      />
                      <span>{item.label}</span>
                    </span>

                    {count !== null && (
                      <span
                        className={`tabular-mono rounded-md px-1.5 py-0.5 text-[0.6875rem] font-medium ${
                          item.id === "logs" && count > 0
                            ? "border border-[var(--pastel-blue-border)] bg-[var(--pastel-blue-bg)] text-[var(--pastel-blue-ink)]"
                            : item.id === "runbooks" && count > 0
                              ? "border border-[var(--pastel-lavender-border)] bg-[var(--pastel-lavender-bg)] text-[var(--pastel-lavender-ink)]"
                              : "bg-[var(--bg-subtle)] text-[var(--text-secondary)]"
                        }`}
                      >
                        {count}
                      </span>
                    )}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
      </div>

      {/* Foundation Status Footer */}
      <div className="space-y-3 border-t border-[var(--border-hairline)] pt-4">
        <div className="rounded-lg border border-[var(--border-hairline)] bg-white p-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-medium text-[var(--text-secondary)]">
              Triage Engine
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-md border border-[var(--pastel-blue-border)] bg-[var(--pastel-blue-bg)] px-1.5 py-0.5 text-[11px] font-medium text-[var(--pastel-blue-ink)]">
              <span
                className="h-1.5 w-1.5 rounded-sm bg-[#3C76B1]"
                aria-hidden="true"
              />
              Foundation
            </span>
          </div>
          <p className="mt-1.5 text-[11px] leading-relaxed text-[var(--text-muted)]">
            Intake workspace ready. AI correlation pipeline will connect in the
            next milestone.
          </p>
        </div>

        <p className="px-1 text-[11px] leading-snug text-[var(--text-muted)]">
          &ldquo;From noisy logs to actionable intelligence.&rdquo;
        </p>
      </div>
    </div>
  );
}
