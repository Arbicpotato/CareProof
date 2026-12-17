import type { Campaign, Donor } from '@/lib/db';

export interface PublicCampaign extends Campaign {
  coverImage?: string;
  imageUrl?: string;
  verificationStatus?: 'verified' | 'pending' | 'rejected';
  releasedAmount?: number;
  treatmentUpdates?: {
    id?: string;
    title: string;
    note: string;
    timestamp: string;
  }[];
  isDemo?: boolean;
}

export interface PublicDonor extends Donor {
  paymentMethod?: 'upi' | 'card' | 'blockchain' | 'razorpay';
  paymentType?: string;
}

/**
 * Made-up demo campaigns used ONLY when Firestore has no active campaigns
 * or when a visitor inspects a demo showcase route (/campaign/demo-*).
 * Contains zero real patient phone numbers or medical documents.
 */
export const DEMO_CAMPAIGNS: PublicCampaign[] = [
  {
    id: 'demo-aarav-cardiac',
    patientName: 'Aarav Verma (Demo)',
    title: 'Pediatric Congenital Heart Repair for 7-Year-Old Aarav',
    disease: 'Congenital Ventricular Septal Defect',
    hospitalName: 'Kokilaben Dhirubhai Ambani Hospital, Mumbai',
    targetAmount: 450000,
    raisedAmount: 285000,
    releasedAmount: 85500,
    story:
      'Aarav is a cheerful 7-year-old who loves drawing and cricket. Doctors have advised an urgent corrective cardiac procedure to close a ventricular septal defect and prevent long-term pulmonary strain. All clinical estimates are structured into three milestone tranches so funds go directly toward admission, surgery, and post-operative ICU recovery.',
    daysLeft: 12,
    isHospitalVerified: true,
    verificationStatus: 'verified',
    hasDocument: true,
    hasAIStory: true,
    createdAt: '2026-11-18T09:30:00.000Z',
    icdCode: 'ICD-10 Q21.0',
    aiTrustScore: 96,
    surgeryStatus: 'Scheduled',
    expenseBreakdown: {
      surgery: 60,
      medicines: 20,
      icu: 20,
    },
    isDemo: true,
  },
  {
    id: 'demo-meera-oncology',
    patientName: 'Meera Nair (Demo)',
    title: 'Targeted Chemotherapy & Bone Marrow Care for Meera',
    disease: 'Acute Lymphoblastic Leukemia',
    hospitalName: 'Tata Memorial Centre, Mumbai',
    targetAmount: 650000,
    raisedAmount: 390000,
    releasedAmount: 117000,
    story:
      'Meera, a 29-year-old primary school teacher, is undergoing induction chemotherapy following an acute leukemia diagnosis. Contributions help cover inpatient isolation care, diagnostic panels, and targeted medication cycles under hospital supervision.',
    daysLeft: 18,
    isHospitalVerified: true,
    verificationStatus: 'verified',
    hasDocument: true,
    hasAIStory: true,
    createdAt: '2026-11-24T14:15:00.000Z',
    icdCode: 'ICD-10 C91.0',
    aiTrustScore: 94,
    surgeryStatus: 'In Progress',
    expenseBreakdown: {
      surgery: 50,
      medicines: 35,
      icu: 15,
    },
    isDemo: true,
  },
  {
    id: 'demo-kabir-renal',
    patientName: 'Kabir Kulkarni (Demo)',
    title: 'Dialysis Bridge & Renal Transplant Support for Kabir',
    disease: 'End-Stage Renal Disease',
    hospitalName: 'Apollo Hospitals, Navi Mumbai',
    targetAmount: 750000,
    raisedAmount: 210000,
    releasedAmount: 0,
    story:
      'Kabir is awaiting scheduled transplant clearance while continuing thrice-weekly dialysis. Clinical intake documents are currently in hospital review prior to milestone tranche release.',
    daysLeft: 24,
    isHospitalVerified: false,
    verificationStatus: 'pending',
    hasDocument: true,
    hasAIStory: false,
    createdAt: '2026-12-01T11:00:00.000Z',
    icdCode: 'ICD-10 N18.6',
    aiTrustScore: 78,
    surgeryStatus: 'Scheduled',
    expenseBreakdown: {
      surgery: 55,
      medicines: 25,
      icu: 20,
    },
    isDemo: true,
  },
];

export const DEMO_DONORS: Record<string, PublicDonor[]> = {
  'demo-aarav-cardiac': [
    {
      id: 'demo-d1',
      name: 'Rohan Deshmukh',
      amount: 25000,
      campaignId: 'demo-aarav-cardiac',
      campaignTitle: 'Pediatric Congenital Heart Repair for 7-Year-Old Aarav',
      timestamp: '2026-12-16T10:15:00.000Z',
      paymentMethod: 'blockchain',
    },
    {
      id: 'demo-d2',
      name: 'Anonymous',
      amount: 10000,
      campaignId: 'demo-aarav-cardiac',
      campaignTitle: 'Pediatric Congenital Heart Repair for 7-Year-Old Aarav',
      timestamp: '2026-12-15T16:40:00.000Z',
      paymentMethod: 'upi',
    },
    {
      id: 'demo-d3',
      name: 'Priya Menon',
      amount: 5000,
      campaignId: 'demo-aarav-cardiac',
      campaignTitle: 'Pediatric Congenital Heart Repair for 7-Year-Old Aarav',
      timestamp: '2026-12-14T08:20:00.000Z',
      paymentMethod: 'blockchain',
    },
  ],
  'demo-meera-oncology': [
    {
      id: 'demo-d4',
      name: 'Vikramaditya Rao',
      amount: 50000,
      campaignId: 'demo-meera-oncology',
      campaignTitle: 'Targeted Chemotherapy & Bone Marrow Care for Meera',
      timestamp: '2026-12-16T07:50:00.000Z',
      paymentMethod: 'blockchain',
    },
    {
      id: 'demo-d5',
      name: 'Anonymous',
      amount: 3500,
      campaignId: 'demo-meera-oncology',
      campaignTitle: 'Targeted Chemotherapy & Bone Marrow Care for Meera',
      timestamp: '2026-12-14T19:05:00.000Z',
      paymentMethod: 'upi',
    },
  ],
  'demo-kabir-renal': [
    {
      id: 'demo-d6',
      name: 'Sneha Joshi',
      amount: 15000,
      campaignId: 'demo-kabir-renal',
      campaignTitle: 'Dialysis Bridge & Renal Transplant Support for Kabir',
      timestamp: '2026-12-15T12:10:00.000Z',
      paymentMethod: 'upi',
    },
  ],
};
