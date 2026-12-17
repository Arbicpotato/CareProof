import React from "react";
import {
  HeartHandshake,
  Plus,
  ShieldCheck,
  Trophy,
  Ambulance as AmbulanceIcon,
  FileText,
  Sparkles,
  Layers,
} from "lucide-react";
import { TabId } from "./types";

export const NAV_GROUPS: {
  group: string;
  items: { id: TabId; label: string; subtitle: string; icon: React.ComponentType<{ className?: string }> }[];
}[] = [
  {
    group: "Clinical Operations",
    items: [
      { id: "donor", label: "Active Cases", subtitle: "Verified medical appeals & escrow funding", icon: HeartHandshake },
      { id: "patient", label: "Submit Appeal", subtitle: "Create a new hospital-backed campaign", icon: Plus },
      { id: "triage", label: "AI Triage", subtitle: "ICD-10 coding & cost estimation", icon: Sparkles },
    ],
  },
  {
    group: "Governance & Settlement",
    items: [
      { id: "admin", label: "Verification Hub", subtitle: "Hospital sign-off & ledger stream", icon: ShieldCheck },
      { id: "csr", label: "CSR Matching Pools", subtitle: "Corporate 1:1 & 2:1 matching funds", icon: Layers },
      { id: "receipts", label: "ERP & 80G Vault", subtitle: "Tax exemption certificates & hashes", icon: FileText },
      { id: "leaderboard", label: "Donor Ledger", subtitle: "Top supporters & live contributions", icon: Trophy },
    ],
  },
  {
    group: "Emergency Logistics",
    items: [
      { id: "ambulance", label: "Ambulance Dispatch", subtitle: "Live GPS telemetry & hospital routing", icon: AmbulanceIcon },
    ],
  },
];

export const ALL_TABS = NAV_GROUPS.flatMap((g) => g.items);
