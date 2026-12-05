"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import {
  CloseOutlineIcon,
  LayersOutlineIcon,
  MenuOutlineIcon,
} from "@/components/ui/Icons";
import { Sidebar } from "./Sidebar";

interface DashboardShellProps {
  children: ReactNode;
}

export function DashboardShell({ children }: DashboardShellProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);

  const openDrawer = useCallback(() => {
    const dialog = dialogRef.current;
    if (!dialog || dialog.open) return;
    dialog.showModal();
    setDrawerOpen(true);
  }, []);

  const closeDrawer = useCallback(() => {
    const dialog = dialogRef.current;
    if (dialog && dialog.open) {
      dialog.close();
    }
    setDrawerOpen(false);
  }, []);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    const handleClose = () => setDrawerOpen(false);
    dialog.addEventListener("close", handleClose);
    return () => dialog.removeEventListener("close", handleClose);
  }, []);

  return (
    <div className="min-h-dvh bg-[var(--bg-workspace)] text-[var(--text-primary)] lg:grid lg:grid-cols-[248px_minmax(0,1fr)]">
      <a href="#main-content" className="skip-link">
        Skip to content
      </a>

      {/* Desktop Light Sidebar */}
      <aside
        aria-label="Primary sidebar"
        className="hidden border-r border-[var(--border-hairline)] bg-[var(--bg-sidebar)] lg:sticky lg:top-0 lg:block lg:h-dvh"
      >
        <Sidebar />
      </aside>

      {/* Mobile Header + Native Modal Navigation Drawer */}
      <div className="flex min-w-0 flex-col">
        <header className="sticky top-0 z-30 flex items-center justify-between border-b border-[var(--border-hairline)] bg-white/95 px-4 py-3 backdrop-blur-sm lg:hidden">
          <Link href="/" className="flex items-center gap-2.5">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-sidebar)] text-[var(--text-primary)]">
              <LayersOutlineIcon className="h-4 w-4" />
            </span>
            <span className="text-[13px] font-semibold tracking-[0.04em] text-[var(--text-primary)]">
              TRACEFORGE AI
            </span>
          </Link>

          <button
            type="button"
            onClick={openDrawer}
            aria-label="Open navigation menu"
            aria-expanded={drawerOpen}
            aria-controls="mobile-nav-drawer"
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--border-hairline)] bg-white text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-sidebar)]"
          >
            <MenuOutlineIcon className="h-4 w-4" />
          </button>
        </header>

        <dialog
          ref={dialogRef}
          id="mobile-nav-drawer"
          aria-label="Navigation menu"
          onClick={(event) => {
            if (event.target === dialogRef.current) {
              closeDrawer();
            }
          }}
          className="m-0 h-dvh max-h-none w-72 max-w-[82vw] border-r border-[var(--border-hairline)] bg-[var(--bg-sidebar)] p-0 backdrop:bg-black/20 lg:hidden"
        >
          <div className="flex h-full flex-col">
            <div className="flex items-center justify-between border-b border-[var(--border-hairline)] px-4 py-3">
              <span className="text-xs font-semibold tracking-[0.04em] text-[var(--text-muted)] uppercase">
                Navigation
              </span>
              <button
                type="button"
                onClick={closeDrawer}
                aria-label="Close navigation menu"
                autoFocus
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border-hairline)] bg-white text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
              >
                <CloseOutlineIcon className="h-4 w-4" />
              </button>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto">
              <Sidebar onNavigate={closeDrawer} />
            </div>
          </div>
        </dialog>

        {/* White Main Workspace */}
        <main
          id="main-content"
          tabIndex={-1}
          className="min-w-0 flex-1 bg-[var(--bg-workspace)] px-5 py-8 sm:px-8 lg:px-12 lg:py-10"
        >
          <div className="mx-auto w-full max-w-6xl">{children}</div>
        </main>
      </div>
    </div>
  );
}
