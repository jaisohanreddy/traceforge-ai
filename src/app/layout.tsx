import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { DashboardShell } from "@/components/layout/DashboardShell";
import { WorkspaceProvider } from "@/context/WorkspaceContext";
import "./globals.css";

export const metadata: Metadata = {
  title: "TRACEFORGE AI · Incident triage workspace",
  description:
    "Deterministic incident triage: parse logs, detect anomalies, correlate them across services in time and match Markdown runbooks, with every finding cited to a file and line.",
};

export const viewport: Viewport = {
  themeColor: "#080c13",
  colorScheme: "dark",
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
