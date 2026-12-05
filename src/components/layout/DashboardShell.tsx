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
    <div className="min-h-dvh text-fg lg:grid lg:grid-cols-[256px_minmax(0,1fr)]">
      <a href="#main-content" className="skip-link">
        Skip to content
      </a>

      {/* Desktop sidebar */}
      <aside
        aria-label="Primary sidebar"
        className="hidden border-r border-line bg-sidebar lg:sticky lg:top-0 lg:block lg:h-dvh"
      >
        <Sidebar />
      </aside>

      {/* Mobile Header + Native Modal Navigation Drawer */}
      <div className="flex min-w-0 flex-col">
        <header className="sticky top-0 z-30 flex items-center justify-between border-b border-line bg-sidebar/95 px-4 py-3 backdrop-blur-sm lg:hidden">
          <Link href="/" className="flex items-center gap-2.5">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg border border-line-strong bg-accent-soft text-accent">
              <LayersOutlineIcon className="h-4 w-4" />
            </span>
            <span className="text-[13px] font-semibold tracking-[0.06em] text-fg">
              TRACEFORGE AI
            </span>
          </Link>

          <button
            type="button"
            onClick={openDrawer}
            aria-label="Open navigation menu"
            aria-expanded={drawerOpen}
            aria-controls="mobile-nav-drawer"
            className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-line-strong bg-raised text-fg transition-colors hover:bg-hover"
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
          className="m-0 h-dvh max-h-none w-72 max-w-[85vw] border-r border-line bg-sidebar p-0 text-fg backdrop:bg-black/60 lg:hidden"
        >
          <div className="flex h-full flex-col">
            <div className="flex items-center justify-between border-b border-line px-4 py-3">
              <span className="eyebrow">
                Navigation
              </span>
              <button
                type="button"
                onClick={closeDrawer}
                aria-label="Close navigation menu"
                autoFocus
                className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-line-strong bg-raised text-fg hover:bg-hover"
              >
                <CloseOutlineIcon className="h-4 w-4" />
              </button>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto">
              <Sidebar onNavigate={closeDrawer} />
            </div>
          </div>
        </dialog>

        {/* Main workspace */}
        <main
          id="main-content"
          tabIndex={-1}
          className="min-w-0 flex-1 px-5 py-8 focus:outline-none sm:px-8 lg:px-12 lg:py-10"
        >
          <div className="mx-auto w-full max-w-6xl">{children}</div>
        </main>
      </div>
    </div>
  );
}
