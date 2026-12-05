export type NavItemId = "overview" | "incidents" | "logs" | "runbooks";

export interface NavItemConfig {
  id: NavItemId;
  label: string;
  href: string;
  description: string;
}

export const NAV_ITEMS: readonly NavItemConfig[] = [
  {
    id: "overview",
    label: "Overview",
    href: "/",
    description: "Run analysis and stage files",
  },
  {
    id: "incidents",
    label: "Incident queue",
    href: "/incidents",
    description: "Triaged incident cards",
  },
  {
    id: "logs",
    label: "System logs",
    href: "/logs",
    description: "Raw telemetry & log files",
  },
  {
    id: "runbooks",
    label: "Runbooks",
    href: "/runbooks",
    description: "Markdown remediation guides",
  },
] as const;
