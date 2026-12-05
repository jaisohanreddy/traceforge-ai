import type { Metadata } from "next";
import type { ReactNode } from "react";
import { DashboardShell } from "@/components/layout/DashboardShell";
import { WorkspaceProvider } from "@/context/WorkspaceContext";
import "./globals.css";

export const metadata: Metadata = {
  title: "TRACEFORGE AI — Incident Triage Workspace",
  description: "From noisy logs to actionable intelligence.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <WorkspaceProvider>
          <DashboardShell>{children}</DashboardShell>
        </WorkspaceProvider>
      </body>
    </html>
  );
}
