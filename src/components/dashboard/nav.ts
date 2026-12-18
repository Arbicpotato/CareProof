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
  Stethoscope,
  Pill,
  FolderHeart,
  FlaskConical,
  ClipboardCheck,
  BedDouble,
  Receipt,
  ClipboardList,
} from "lucide-react";
import type { UserRole } from "@/lib/db";
import { TabId } from "./types";

export const NAV_GROUPS: {
  group: string;
  items: {
    id: TabId;
    label: string;
    subtitle: string;
    icon: React.ComponentType<{ className?: string }>;
    roles?: UserRole[];
  }[];
}[] = [
  {
    group: "Clinical Operations",
    items: [
      { id: "donor", label: "Active Cases", subtitle: "Verified medical appeals & funding", icon: HeartHandshake },
      { id: "patient", label: "Submit Appeal", subtitle: "Create a new hospital-backed campaign", icon: Plus },
      { id: "triage", label: "AI Triage", subtitle: "ICD-10 coding & cost estimation", icon: Sparkles },
      { id: "care", label: "Beds, Labs & Doctors", subtitle: "Nearby ICU beds, lab rates & specialist ratings", icon: Stethoscope },
      { id: "medicines", label: "Medicine Reminders", subtitle: "Dose schedules, prescription AI scan & alerts", icon: Pill },
      { id: "passport", label: "Health Passport", subtitle: "Cross-hospital reports, follow-ups & bill clarity", icon: FolderHeart },
      { id: "doctor_workspace", label: "Doctor Workspace", subtitle: "SOAP notes, AI drafter, lab orders & e-Rx", icon: ClipboardCheck, roles: ["doctor", "admin", "super_admin"] },
      { id: "lab_portal", label: "Lab Diagnostics", subtitle: "Barcode samples, results & critical alerts", icon: FlaskConical, roles: ["lab_staff", "doctor", "nurse", "admin", "super_admin"] },
      { id: "pharmacy_portal", label: "Pharmacy Console", subtitle: "Dispensing queue, batch & expiry inventory", icon: Pill, roles: ["pharmacist", "doctor", "admin", "super_admin"] },
      { id: "nurse_station", label: "Nurse & Ward Ops", subtitle: "Admissions, vitals, MAR & bed cleaning", icon: BedDouble, roles: ["nurse", "doctor", "receptionist", "admin", "emergency_staff", "super_admin"] },
      { id: "billing_insurance", label: "Billing & Claims", subtitle: "Itemized invoices & insurance claims", icon: Receipt, roles: ["billing_staff", "receptionist", "admin", "super_admin"] },
      { id: "reception_desk", label: "Reception Desk", subtitle: "Patient UHID registration, check-in & queue", icon: ClipboardList, roles: ["receptionist", "doctor", "admin", "super_admin"] },
    ],
  },
  {
    group: "Governance & Settlement",
    items: [
      { id: "admin", label: "Verification Hub", subtitle: "Hospital sign-off & audit log", icon: ShieldCheck, roles: ["admin", "super_admin"] },
      { id: "csr", label: "CSR Matching Pools", subtitle: "Corporate 1:1 & 2:1 matching funds", icon: Layers },
      { id: "receipts", label: "Receipts Vault", subtitle: "Sample receipts & references", icon: FileText },
      { id: "leaderboard", label: "Top Donors", subtitle: "Top supporters & live contributions", icon: Trophy },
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

export function getDefaultTabForRole(role?: string | null): TabId {
  switch (role) {
    case "doctor":
      return "doctor_workspace";
    case "admin":
    case "super_admin":
      return "admin";
    case "nurse":
      return "nurse_station";
    case "receptionist":
      return "reception_desk";
    case "lab_staff":
      return "lab_portal";
    case "pharmacist":
      return "pharmacy_portal";
    case "billing_staff":
      return "billing_insurance";
    case "emergency_staff":
      return "ambulance";
    default:
      return "donor";
  }
}
