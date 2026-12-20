export interface MilestoneTranche {
  index: 0 | 1 | 2;
  name: string;
  percent: 30 | 40;
  released: boolean;
  releasedAmount?: number;
  releasedAt?: string;
  releasedBy?: string;
  hospitalNotes?: string;
  txRef?: string;
}

export type UserRole =
  | "patient"
  | "doctor"
  | "nurse"
  | "receptionist"
  | "admin"
  | "lab_staff"
  | "pharmacist"
  | "billing_staff"
  | "emergency_staff"
  | "super_admin";

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  role: UserRole;
  licenseId?: string;
  hospitalId?: string;
  department?: string;
  verified: boolean;
  createdAt: string;
}

export interface PatientProfile {
  uid: string;
  uhid: string;
  abhaId?: string;
  fullName: string;
  phone: string;
  email?: string;
  dateOfBirth?: string;
  gender?: "male" | "female" | "other";
  bloodGroup?: string;
  allergies: string[];
  chronicConditions: string[];
  emergencyContactName?: string;
  emergencyContactPhone?: string;
  caregiverUids: string[];
  createdAt: string;
  updatedAt: string;
}

export interface ConsentRecord {
  id?: string;
  patientUid: string;
  granteeUid?: string;
  granteeRole: UserRole;
  granteeName: string;
  scope: ("records" | "labs" | "prescriptions" | "billing" | "emergency")[];
  status: "active" | "revoked";
  expiresAt: string;
  createdAt: string;
  revokedAt?: string;
}

export interface AuditLogEntry {
  id?: string;
  actorUid: string;
  actorRole: UserRole | string;
  action: string;
  resourceType: string;
  resourceId: string;
  patientUid?: string;
  outcome: "allowed" | "denied" | "break_glass";
  details?: string;
  timestamp: string;
}

export interface WorkflowInstance {
  id?: string;
  eventType: string;
  idempotencyKey: string;
  status: "pending" | "completed" | "failed" | "dead_letter";
  payload: Record<string, unknown>;
  attempts: number;
  lastError?: string;
  createdAt: string;
  updatedAt: string;
}

export interface Campaign {
  id?: string; // Firestore document ID
  patientName: string;
  title: string;
  disease: string;
  hospitalName: string;
  targetAmount: number;
  raisedAmount: number;
  story: string;
  daysLeft: number;
  isHospitalVerified: boolean;
  releasedTranches?: number; // written only by /api/escrow/release
  releasedAmount?: number;
  hasDocument: boolean;
  hasAIStory: boolean;
  createdAt: string;
  patientPhone?: string;
  ipfsCid?: string;
  icdCode?: string;
  icd10Code?: string;
  bodySystem?: "all" | "cardiac" | "neuro" | "spine";
  esiLevel?: 1 | 2 | 3 | 4 | 5;
  milestones?: MilestoneTranche[];
  aiTrustScore?: number;
  aiFraudProbability?: number;
  aiAuditReport?: string;
  lastAuditedAt?: string;
  surgeryStatus?: "Scheduled" | "In Progress" | "Completed";
  expenseBreakdown?: {
    surgery: number;
    medicines: number;
    icu: number;
  };
}

export interface HospitalNode {
  id?: string;
  name: string;
  lat: number;
  lng: number;
  phone: string;
  address: string;
  availableIcuBeds?: number;
}

export interface CSRPool {
  id?: string;
  sponsorName: string;
  title: string;
  focusDisease: string;
  matchRatio: number;
  totalBudget: number;
  remainingBudget: number;
  active: boolean;
  createdAt: string;
}

export interface Donor {
  id?: string;
  name: string;
  email?: string;
  amount: number;
  campaignId: string;
  campaignTitle: string;
  timestamp: string;
}

export interface ActivityLog {
  id?: string;
  type: "donation" | "verification" | "creation" | "transit";
  message: string;
  timestamp: string;
}

export interface MedicalReceipt {
  id?: string;
  receiptId: string;
  txHash: string;
  donorUid?: string;
  patientName: string;
  patientId: string;
  donorName: string;
  hospitalName: string;
  hospitalBillingId: string;
  disease: string;
  icdCode: string;
  amountInr: number;
  csrMatchedAmount?: number;
  paymentMethod: "upi" | "card" | "netbanking";
  taxExemptionCode: string;
  timestamp: string;
  qrChecksum: string;
  verificationHash?: string;
  breakdown: {
    hospitalDepositPercent: number;
    surgicalSuppliesPercent: number;
    postOpCarePercent: number;
  };
}

export interface TriageAssessment {
  patientName: string;
  disease: string;
  symptomSeverity: number; // 1 to 10
  hospitalName: string;
  icdCode: string;
  icd10Code?: string;
  esiLevel?: 1 | 2 | 3 | 4 | 5;
  bodySystem?: "all" | "cardiac" | "neuro" | "spine";
  estimatedCostRange: string;
  suggestedTarget: number;
  icuDays: number;
  urgencyLevel: "Critical" | "Moderate" | "Stable";
  recommendedCSR: string;
  timestamp: string;
}

export function calculateTriageMetrics(
  disease: string,
  severity: number,
  _hospitalName: string
): {
  icdCode: string;
  estimatedCostRange: string;
  suggestedTarget: number;
  icuDays: number;
  urgencyLevel: "Critical" | "Moderate" | "Stable";
  recommendedCSR: string;
} {
  const cleanDisease = disease.toLowerCase();
  
  let icdCode = "ICD-10 General";
  let baseCost = 500000;
  let icuDays = 3;
  
  if (cleanDisease.includes("leukemia")) {
    icdCode = "ICD-10 C91.0";
    baseCost = 650000;
    icuDays = 7;
  } else if (cleanDisease.includes("bypass") || cleanDisease.includes("heart") || cleanDisease.includes("cardiac")) {
    icdCode = "ICD-10 Z95.1";
    baseCost = 450000;
    icuDays = 4;
  } else if (cleanDisease.includes("spinal") || cleanDisease.includes("spine")) {
    icdCode = "ICD-10 M43.1";
    baseCost = 800000;
    icuDays = 5;
  } else if (cleanDisease.includes("brain") || cleanDisease.includes("tumor")) {
    icdCode = "ICD-10 C71.9";
    baseCost = 900000;
    icuDays = 8;
  } else if (cleanDisease.includes("kidney") || cleanDisease.includes("renal")) {
    icdCode = "ICD-10 N18.6";
    baseCost = 750000;
    icuDays = 6;
  } else if (cleanDisease.includes("liver")) {
    icdCode = "ICD-10 K70.4";
    baseCost = 1800000;
    icuDays = 12;
  } else if (cleanDisease.includes("burn") || cleanDisease.includes("trauma")) {
    icdCode = "ICD-10 T31.4";
    baseCost = 550000;
    icuDays = 6;
  }

  const multiplier = 1 + (severity - 5) * 0.1;
  const suggestedTarget = Math.round(baseCost * Math.max(0.7, multiplier));
  const estimatedMin = Math.round(suggestedTarget * 0.85);
  const estimatedMax = Math.round(suggestedTarget * 1.25);

  let urgencyLevel: "Critical" | "Moderate" | "Stable" = "Moderate";
  if (severity >= 8 || suggestedTarget >= 750000) {
    urgencyLevel = "Critical";
  } else if (severity <= 4) {
    urgencyLevel = "Stable";
  }

  const csrFunds = [
    `Tata Trusts Emergency Healthcare Fund (${_hospitalName || "Partner Hospital"})`,
    "Reliance Foundation Medical Relief Pool",
    "Apollo Care Philanthropic Fund",
    "PM National Relief Healthcare Reserve"
  ];
  const hashIndex = cleanDisease.split("").reduce((acc, ch) => acc + ch.charCodeAt(0), 0) % csrFunds.length;
  const recommendedCSR = csrFunds[hashIndex];

  return {
    icdCode,
    estimatedCostRange: `₹${estimatedMin.toLocaleString()} - ₹${estimatedMax.toLocaleString()}`,
    suggestedTarget,
    icuDays: Math.max(1, Math.round(icuDays * (severity / 5))),
    urgencyLevel,
    recommendedCSR
  };
}

// ---------------------------------------------------------
// Score Calculations (Pure Functions)
// ---------------------------------------------------------

export function calculateUrgencyScore(campaign: Campaign): number {
  const diseaseSeverities: Record<string, number> = {
    "Leukemia": 90,
    "Acute Lymphoblastic Leukemia": 90,
    "Cardiac Bypass": 85,
    "Heart Bypass Surgery": 85,
    "Spinal Reconstructive Surgery": 70,
    "Spinal Reconstructive": 70,
    "Brain Tumor": 95,
    "Kidney Transplant": 80,
    "Chemotherapy": 75,
    "Fracture": 30,
    "Hernia": 25,
  };

  const diseaseName = campaign.disease ? campaign.disease.trim() : "";
  const severity = diseaseSeverities[diseaseName] || 50;

  let daysUrgency = 0;
  if (campaign.daysLeft <= 3) daysUrgency = 95;
  else if (campaign.daysLeft <= 7) daysUrgency = 80;
  else if (campaign.daysLeft <= 15) daysUrgency = 60;
  else if (campaign.daysLeft <= 30) daysUrgency = 40;
  else daysUrgency = 20;

  const percentRaised = campaign.targetAmount > 0 ? (campaign.raisedAmount / campaign.targetAmount) * 100 : 0;
  const fundingUrgency = Math.max(0, 100 - percentRaised);

  const score = Math.round(severity * 0.5 + daysUrgency * 0.3 + fundingUrgency * 0.2);
  return Math.min(100, Math.max(0, score));
}

export function getUrgencyCategory(score: number): {
  label: "Critical" | "Moderate" | "Stable";
  color: string;
  bgColor: string;
  icon: string;
} {
  if (score >= 80) {
    return {
      label: "Critical",
      color: "text-[#B91C1C]",
      bgColor: "bg-[#FEF2F2] border border-[#FECACA]",
      icon: "●",
    };
  } else if (score >= 40) {
    return {
      label: "Moderate",
      color: "text-[#B45309]",
      bgColor: "bg-[#FFFBEB] border border-[#FDE68A]",
      icon: "●",
    };
  } else {
    return {
      label: "Stable",
      color: "text-[#047857]",
      bgColor: "bg-[#ECFDF5] border border-[#A7F3D0]",
      icon: "●",
    };
  }
}

export function calculateTrustScore(campaign: Campaign): number {
  let score = 50; // base score
  if (campaign.isHospitalVerified) score += 20;
  if (campaign.hasDocument) score += 15;
  if (campaign.hasAIStory) score += 15;
  return Math.min(100, score);
}

export function getPredictiveIndicator(campaign: Campaign): string {
  const urgency = calculateUrgencyScore(campaign);
  const percentRaised = campaign.targetAmount > 0 ? (campaign.raisedAmount / campaign.targetAmount) * 100 : 0;

  if (percentRaised >= 100) {
    return "Goal achieved successfully!";
  }

  if (urgency >= 80) {
    return "High-urgency case. Illustrative heuristic estimate — live funding pace depends on donor activity.";
  } else if (urgency >= 50) {
    return "Moderate-urgency case. Illustrative heuristic estimate — live pacing requires recent donor history.";
  } else {
    return "Standard timeline. Illustrative heuristic estimate — no real-time completion guarantee.";
  }
}

