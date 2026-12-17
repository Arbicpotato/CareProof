import {
  Campaign,
  Donor,
  ActivityLog,
  MedicalReceipt,
  HospitalNode,
  CSRPool,
} from "@/lib/db";

export interface Ambulance {
  id?: string;
  vehicleNumber: string;
  driverName: string;
  driverPhone: string;
  lat: number;
  lng: number;
  status: string;
  step?: number;
}

export type AuditedCampaign = Campaign & {
  aiTrustScore?: number;
  aiAuditReport?: string;
  aiFraudProbability?: number;
  aiMismatchFound?: boolean;
  isFlagged?: boolean;
  icdCode?: string;
  lastAuditedAt?: string;
  ipfsUrl?: string;
  ipfsCid?: string;
};

export interface NotificationItem {
  id?: string;
  type?: string;
  deliveryChannel?: string;
  emailStatus?: string;
  deliveryStatus?: string;
  donorEmail?: string;
  patientPhone?: string;
  thankYouMessage?: string;
  alertMessage?: string;
  timestamp: string;
}

export interface DashboardUser {
  uid: string;
  email?: string | null;
  role: string;
  staff: boolean;
}

export type TabId =
  | "donor"
  | "patient"
  | "admin"
  | "leaderboard"
  | "ambulance"
  | "receipts"
  | "triage"
  | "care"
  | "medicines"
  | "passport"
  | "doctor_workspace"
  | "lab_portal"
  | "pharmacy_portal"
  | "nurse_station"
  | "billing_insurance"
  | "reception_desk"
  | "csr";

export type ShowToastFn = (message: string, type?: "success" | "error" | "info") => void;

export interface SharedDashboardProps {
  user: DashboardUser | null;
  campaigns: AuditedCampaign[];
  donors: Donor[];
  logs: ActivityLog[];
  receipts: MedicalReceipt[];
  csrPools: CSRPool[];
  ambulances: Ambulance[];
  hospitals: HospitalNode[];
  notifications: NotificationItem[];
  showToast: ShowToastFn;
  setActiveTab: (tab: TabId) => void;
}

export const STAFF_TABS: TabId[] = [
  "admin",
  "ambulance",
  "csr",
  "doctor_workspace",
  "lab_portal",
  "pharmacy_portal",
  "nurse_station",
  "billing_insurance",
  "reception_desk",
];

