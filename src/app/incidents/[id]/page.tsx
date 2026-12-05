import type { Metadata } from "next";
import { IncidentDetailView } from "@/components/incident/IncidentDetailView";

interface IncidentPageProps {
  params: Promise<{ id: string }>;
}

export async function generateMetadata({ params }: IncidentPageProps): Promise<Metadata> {
  const { id } = await params;
  return { title: `${id} · TRACEFORGE AI` };
}

export default async function IncidentPage({ params }: IncidentPageProps) {
  const { id } = await params;
  return <IncidentDetailView incidentId={decodeURIComponent(id)} />;
}
