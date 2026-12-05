"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  IncidentPulseIcon,
  LayersOutlineIcon,
  LogFileIcon,
  OverviewIcon,
  RunbookIcon,
  ShieldCheckIcon,
} from "@/components/ui/Icons";
import { useWorkspace } from "@/context/WorkspaceContext";
import { pluralize } from "@/lib/format";
import { NAV_ITEMS, type NavItemId } from "./NavigationItems";
import { STATUS_TONES } from "@/components/ui/tones";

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
  const { logFiles, runbooks, report, analysis } = useWorkspace();

  const counts: Record<NavItemId, number | null> = {
    overview: null,
    incidents: report ? report.incidents.length : null,
    logs: logFiles.length,
    runbooks: runbooks.length,
  };

  const status =
    analysis.status === "running"
      ? "Analysing…"
      : analysis.status === "error"
        ? "Last run failed"
        : report
          ? `${pluralize(report.incidents.length, "incident")} found`
          : "Idle";

  return (
    <div className="flex h-full flex-col justify-between px-3.5 py-5">
      <div className="space-y-7">
        <Link href="/" onClick={onNavigate} className="flex items-center gap-2.5 rounded-lg px-2 py-1">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-line-strong bg-accent-soft text-accent">
            <LayersOutlineIcon className="h-4 w-4" />
          </span>
          <span className="min-w-0">
            <span className="block text-[13px] font-semibold tracking-[0.06em] text-fg">TRACEFORGE AI</span>
            <span className="block truncate text-[11px] text-fg-muted">Incident triage engine</span>
          </span>
        </Link>

        <nav aria-label="Workspace">
          <ul className="space-y-1">
            {NAV_ITEMS.map((item) => {
              const Icon = ICONS[item.id];
              const isActive = item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
              const count = counts[item.id];
              return (
                <li key={item.id}>
                  <Link
                    href={item.href}
                    onClick={onNavigate}
                    aria-current={isActive ? "page" : undefined}
                    className={`flex items-center justify-between rounded-lg border px-2.5 py-2 text-[13px] font-medium transition-colors ${
                      isActive
                        ? "border-line-strong bg-raised text-fg"
                        : "border-transparent text-fg-2 hover:bg-hover hover:text-fg"
                    }`}
                  >
                    <span className="flex items-center gap-2.5">
                      <Icon className={`h-4 w-4 shrink-0 ${isActive ? "text-accent" : "text-fg-muted"}`} />
                      {item.label}
                    </span>
                    {count !== null && (
                      <span className="tabular rounded-md bg-inset px-1.5 py-0.5 text-[0.6875rem] font-medium text-fg-2">
                        {count}
                        <span className="sr-only"> {item.id === "incidents" ? "incidents" : "files staged"}</span>
                      </span>
                    )}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
      </div>

      <div className="space-y-3 border-t border-line pt-4">
        <div className="rounded-lg border border-line bg-surface p-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-medium text-fg-2">Deterministic engine</span>
            <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-fg" aria-live="polite">
              <span
                className={`h-1.5 w-1.5 rounded-full ${analysis.status === "running" ? "bg-accent animate-pulse-dot" : report ? STATUS_TONES.success.fill : STATUS_TONES.neutral.fill}`}
                aria-hidden="true"
              />
              {status}
            </span>
          </div>
          <p className="mt-2 flex items-start gap-1.5 text-[11px] leading-relaxed text-fg-muted">
            <ShieldCheckIcon className="mt-px h-3.5 w-3.5 shrink-0" />
            Rule-based, no LLM. Files are processed locally and never uploaded.
          </p>
        </div>
      </div>
    </div>
  );
}
