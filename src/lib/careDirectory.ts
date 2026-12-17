export interface HospitalBedFacility {
  id: string;
  name: string;
  city: string;
  address: string;
  phone: string;
  lat: number;
  lng: number;
  icuBedsAvailable: number;
  normalBedsAvailable: number;
  icuRatePerDay: number;
  normalRatePerDay: number;
  rating: number;
}

export interface LabTestItem {
  id: string;
  name: string;
  category: string;
  priceInr: number;
  turnaround: string;
}

export interface DiagnosticLab {
  id: string;
  name: string;
  address: string;
  phone: string;
  lat: number;
  lng: number;
  rating: number;
  homeCollectionAvailable: boolean;
  tests: LabTestItem[];
}

export type DoctorSpecialty =
  | "Cardiology"
  | "Dermatology"
  | "Gynecology"
  | "Neurology"
  | "Orthopedics"
  | "Pediatrics"
  | "General Medicine"
  | "Oncology";

export interface DoctorProfile {
  id: string;
  name: string;
  specialty: DoctorSpecialty;
  qualification: string;
  experienceYears: number;
  hospitalName: string;
  address: string;
  lat: number;
  lng: number;
  consultationFeeInr: number;
  rating: number;
  reviewCount: number;
  availableSlots: string[];
}

export const DOCTOR_SPECIALTIES: DoctorSpecialty[] = [
  "Cardiology",
  "Dermatology",
  "Gynecology",
  "Neurology",
  "Orthopedics",
  "Pediatrics",
  "General Medicine",
  "Oncology",
];

export const HOSPITAL_BED_DIRECTORY: HospitalBedFacility[] = [
  {
    id: "hosp-lilavati",
    name: "Lilavati Hospital & Research Centre",
    city: "Mumbai",
    address: "A-791, Bandra Reclamation, Bandra West",
    phone: "+91 22 2675 1000",
    lat: 19.0506,
    lng: 72.8277,
    icuBedsAvailable: 6,
    normalBedsAvailable: 24,
    icuRatePerDay: 14500,
    normalRatePerDay: 4200,
    rating: 4.8,
  },
  {
    id: "hosp-kokilaben",
    name: "Kokilaben Dhirubhai Ambani Hospital",
    city: "Mumbai",
    address: "Rao Saheb Achutrao Patwardhan Marg, Andheri West",
    phone: "+91 22 4269 6969",
    lat: 19.1312,
    lng: 72.8252,
    icuBedsAvailable: 9,
    normalBedsAvailable: 31,
    icuRatePerDay: 16000,
    normalRatePerDay: 4800,
    rating: 4.9,
  },
  {
    id: "hosp-sevenhills",
    name: "SevenHills Hospital",
    city: "Mumbai",
    address: "Marol Maroshi Road, Andheri East",
    phone: "+91 22 6767 6767",
    lat: 19.1156,
    lng: 72.8785,
    icuBedsAvailable: 11,
    normalBedsAvailable: 42,
    icuRatePerDay: 11500,
    normalRatePerDay: 3200,
    rating: 4.6,
  },
  {
    id: "hosp-fortis",
    name: "Fortis Hospital, Mulund",
    city: "Mumbai",
    address: "Mulund Goregaon Link Road, Mulund West",
    phone: "+91 22 4111 4111",
    lat: 19.1678,
    lng: 72.9554,
    icuBedsAvailable: 7,
    normalBedsAvailable: 28,
    icuRatePerDay: 13200,
    normalRatePerDay: 3800,
    rating: 4.7,
  },
  {
    id: "hosp-apollo",
    name: "Apollo Hospitals, Navi Mumbai",
    city: "Navi Mumbai",
    address: "Parsik Hill Road, Sector 23, CBD Belapur",
    phone: "+91 22 3350 3350",
    lat: 19.0194,
    lng: 73.018,
    icuBedsAvailable: 8,
    normalBedsAvailable: 35,
    icuRatePerDay: 13800,
    normalRatePerDay: 4000,
    rating: 4.8,
  },
];

export const LAB_TEST_CATALOG: LabTestItem[] = [
  { id: "test-cbc", name: "Complete Blood Count (CBC)", category: "Hematology", priceInr: 350, turnaround: "6 hrs" },
  { id: "test-lipid", name: "Lipid Profile", category: "Cardiac Risk", priceInr: 800, turnaround: "12 hrs" },
  { id: "test-hba1c", name: "HbA1c (Glycated Hemoglobin)", category: "Diabetes", priceInr: 550, turnaround: "8 hrs" },
  { id: "test-thyroid", name: "Thyroid Panel (T3, T4, TSH)", category: "Endocrine", priceInr: 650, turnaround: "12 hrs" },
  { id: "test-lft", name: "Liver & Kidney Function (LFT + KFT)", category: "Biochemistry", priceInr: 1100, turnaround: "12 hrs" },
  { id: "test-ecg", name: "12-Lead Digital ECG", category: "Cardiac", priceInr: 400, turnaround: "Instant" },
  { id: "test-echo", name: "2D Echocardiography", category: "Cardiac", priceInr: 1800, turnaround: "2 hrs" },
  { id: "test-ct", name: "HRCT Chest Scan", category: "Radiology", priceInr: 3200, turnaround: "6 hrs" },
  { id: "test-mri", name: "MRI Brain / Spine", category: "Radiology", priceInr: 4800, turnaround: "12 hrs" },
];

export const DIAGNOSTIC_LABS: DiagnosticLab[] = [
  {
    id: "lab-metropolis-bandra",
    name: "Metropolis Healthcare Diagnostics, Bandra",
    address: "Hill Road, Bandra West, Mumbai",
    phone: "+91 22 3399 3939",
    lat: 19.0556,
    lng: 72.8312,
    rating: 4.7,
    homeCollectionAvailable: true,
    tests: LAB_TEST_CATALOG,
  },
  {
    id: "lab-lal-andheri",
    name: "Dr. Lal PathLabs, Andheri West",
    address: "Veera Desai Road, Andheri West, Mumbai",
    phone: "+91 22 4908 1122",
    lat: 19.1363,
    lng: 72.8331,
    rating: 4.6,
    homeCollectionAvailable: true,
    tests: LAB_TEST_CATALOG.slice(0, 7),
  },
  {
    id: "lab-suburban-marol",
    name: "Suburban Diagnostics, Andheri East",
    address: "Marol Naka, Andheri East, Mumbai",
    phone: "+91 22 6170 0000",
    lat: 19.1197,
    lng: 72.8826,
    rating: 4.8,
    homeCollectionAvailable: true,
    tests: LAB_TEST_CATALOG,
  },
  {
    id: "lab-thyrocare-navi",
    name: "Thyrocare Aarogyam Center, Vashi",
    address: "Sector 17, Vashi, Navi Mumbai",
    phone: "+91 22 2789 4455",
    lat: 19.0745,
    lng: 72.9978,
    rating: 4.5,
    homeCollectionAvailable: true,
    tests: LAB_TEST_CATALOG.slice(0, 6),
  },
];

export const DOCTORS_DIRECTORY: DoctorProfile[] = [
  {
    id: "doc-ramakanta-panda",
    name: "Dr. Ramakanta Panda",
    specialty: "Cardiology",
    qualification: "MCh (CVTS), AIIMS",
    experienceYears: 30,
    hospitalName: "Asian Heart Institute, Bandra Kurla Complex",
    address: "G/N Block, BKC, Bandra East, Mumbai",
    lat: 19.0662,
    lng: 72.8645,
    consultationFeeInr: 2000,
    rating: 4.9,
    reviewCount: 142,
    availableSlots: ["10:00 AM", "11:30 AM", "04:00 PM"],
  },
  {
    id: "doc-ashwin-mehta",
    name: "Dr. Ashwin B. Mehta",
    specialty: "Cardiology",
    qualification: "MD, DM (Cardiology)",
    experienceYears: 35,
    hospitalName: "Jaslok Hospital & Research Centre",
    address: "15, Dr. G Deshmukh Marg, Pedder Road, Mumbai",
    lat: 18.9716,
    lng: 72.8098,
    consultationFeeInr: 1800,
    rating: 4.8,
    reviewCount: 98,
    availableSlots: ["09:30 AM", "12:00 PM", "05:00 PM"],
  },
  {
    id: "doc-rashmi-shetty",
    name: "Dr. Rashmi Shetty",
    specialty: "Dermatology",
    qualification: "MD (Dermatology), DDV",
    experienceYears: 20,
    hospitalName: "Ra Aesthetics & Dermatology, Santacruz",
    address: "SV Road, Santacruz West, Mumbai",
    lat: 19.0816,
    lng: 72.8384,
    consultationFeeInr: 1500,
    rating: 4.8,
    reviewCount: 116,
    availableSlots: ["11:00 AM", "02:30 PM", "05:30 PM"],
  },
  {
    id: "doc-hrishikesh-pai",
    name: "Dr. Hrishikesh Pai",
    specialty: "Gynecology",
    qualification: "MD, FCPS, FICOG",
    experienceYears: 28,
    hospitalName: "Lilavati Hospital & Research Centre",
    address: "A-791, Bandra Reclamation, Bandra West, Mumbai",
    lat: 19.0506,
    lng: 72.8277,
    consultationFeeInr: 1600,
    rating: 4.9,
    reviewCount: 134,
    availableSlots: ["10:30 AM", "01:00 PM", "04:30 PM"],
  },
  {
    id: "doc-mohit-bhatt",
    name: "Dr. Mohit Bhatt",
    specialty: "Neurology",
    qualification: "MD, DM (Neurology)",
    experienceYears: 29,
    hospitalName: "Kokilaben Dhirubhai Ambani Hospital",
    address: "Four Bungalows, Andheri West, Mumbai",
    lat: 19.1312,
    lng: 72.8252,
    consultationFeeInr: 1800,
    rating: 4.9,
    reviewCount: 109,
    availableSlots: ["10:00 AM", "03:00 PM", "06:00 PM"],
  },
  {
    id: "doc-sanjay-agarwala",
    name: "Dr. Sanjay Agarwala",
    specialty: "Orthopedics",
    qualification: "MS (Ortho), MCh (UK)",
    experienceYears: 32,
    hospitalName: "P.D. Hinduja Hospital, Mahim",
    address: "Veer Savarkar Marg, Mahim West, Mumbai",
    lat: 19.0335,
    lng: 72.8384,
    consultationFeeInr: 1700,
    rating: 4.8,
    reviewCount: 87,
    availableSlots: ["09:00 AM", "11:30 AM", "04:00 PM"],
  },
  {
    id: "doc-mukesh-sankhla",
    name: "Dr. Mukesh Sankhla",
    specialty: "Pediatrics",
    qualification: "MD (Pediatrics), Fellowship NICU",
    experienceYears: 18,
    hospitalName: "SevenHills Hospital, Marol",
    address: "Marol Maroshi Road, Andheri East, Mumbai",
    lat: 19.1156,
    lng: 72.8785,
    consultationFeeInr: 1000,
    rating: 4.7,
    reviewCount: 74,
    availableSlots: ["10:00 AM", "12:30 PM", "06:00 PM"],
  },
  {
    id: "doc-suresh-advani",
    name: "Dr. Suresh Advani",
    specialty: "Oncology",
    qualification: "MD, Padma Bhushan Medical Oncologist",
    experienceYears: 40,
    hospitalName: "S.L. Raheja Hospital (Fortis Associate)",
    address: "Raheja Rugnalaya Marg, Mahim West, Mumbai",
    lat: 19.0462,
    lng: 72.8422,
    consultationFeeInr: 2200,
    rating: 4.9,
    reviewCount: 165,
    availableSlots: ["11:00 AM", "02:00 PM", "04:30 PM"],
  },
  {
    id: "doc-farah-ingole",
    name: "Dr. Farah Ingole",
    specialty: "General Medicine",
    qualification: "MD (Internal Medicine)",
    experienceYears: 15,
    hospitalName: "Apollo Hospitals, Navi Mumbai",
    address: "Sector 23, CBD Belapur, Navi Mumbai",
    lat: 19.0194,
    lng: 73.018,
    consultationFeeInr: 900,
    rating: 4.7,
    reviewCount: 62,
    availableSlots: ["09:30 AM", "01:30 PM", "05:30 PM"],
  },
];

export function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}
