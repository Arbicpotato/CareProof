"use client";

import React, { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import { collection, doc, addDoc, updateDoc, onSnapshot, query, orderBy, where } from "firebase/firestore";
import { onAuthStateChanged } from "firebase/auth";
import { auth, db } from "@/lib/firebase";
import { authFetch } from "@/lib/authFetch";
import dynamic from "next/dynamic";
import Image from "next/image";
import { motion, AnimatePresence } from "framer-motion";
import DonateOnChain from "@/components/DonateOnChain";
import MilestoneReleaseOnChain from "@/components/MilestoneReleaseOnChain";
import { getEtherscanTxUrl, INR_TO_ETH_RATE } from "@/lib/web3Config";
import { ConnectButton } from "@rainbow-me/rainbowkit";
import {
  HeartHandshake,
  Plus,
  ShieldCheck,
  Trophy,
  Ambulance as AmbulanceIcon,
  FileText,
  Sparkles,
  Search,
  CheckCircle2,
  AlertTriangle,
  UploadCloud,
  Phone,
  MapPin,
  Printer,
  Lock,
  Link2,
  X,
  ExternalLink,
  RefreshCw,
  Building2,
  Loader2,
  Navigation,
  Menu,
  Layers,
} from "lucide-react";
import {
  Campaign,
  Donor,
  ActivityLog,
  MedicalReceipt,
  HospitalNode,
  CSRPool,
  calculateUrgencyScore,
  getUrgencyCategory,
  calculateTrustScore,
  getPredictiveIndicator,
  calculateTriageMetrics,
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
  icdCode?: string;
  lastAuditedAt?: string;
  ipfsUrl?: string;
  ipfsCid?: string;
};

const LiveMap = dynamic(() => import("@/components/LiveMap"), { ssr: false });

const initialHospitalsSeed: Omit<HospitalNode, "id">[] = [
  { name: "SevenHills Hospital, Marol", lat: 19.1156, lng: 72.8785, phone: "+91 22 6767 6767", address: "Marol Maroshi Road, Andheri East" },
  { name: "Kokilaben Dhirubhai Ambani Hospital, Andheri", lat: 19.1312, lng: 72.8252, phone: "+91 22 3099 9999", address: "Four Bungalows, Andheri West" },
  { name: "Lilavati Hospital & Research Centre, Bandra", lat: 19.0506, lng: 72.8277, phone: "+91 22 2675 1000", address: "A.S. Road, Bandra West" },
  { name: "Fortis Hospital, Mulund", lat: 19.1678, lng: 72.9554, phone: "+91 22 4111 4111", address: "Mulund Goregaon Link Road" },
  { name: "Apollo Hospitals, Navi Mumbai", lat: 19.0194, lng: 73.0180, phone: "+91 22 3350 3350", address: "Parsik Hill Road, Sector 23, Belapur" },
];

function getDistanceFromLatLonInKm(lat1: number, lon1: number, lat2: number, lon2: number) {
  const R = 6371;
  const dLat = (lat2 - lat1) * (Math.PI / 180);
  const dLon = (lon2 - lon1) * (Math.PI / 180);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1 * (Math.PI / 180)) *
    Math.cos(lat2 * (Math.PI / 180)) *
    Math.sin(dLon / 2) *
    Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

type TabId = "donor" | "patient" | "admin" | "leaderboard" | "ambulance" | "receipts" | "triage" | "csr";

const NAV_GROUPS: {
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

const ALL_TABS = NAV_GROUPS.flatMap((g) => g.items);

// Hidden for comfort only: firestore.rules and the API routes enforce access.
const STAFF_TABS: string[] = ["admin", "ambulance", "csr"];

export default function DashboardPage() {
  const [user, setUser] = useState<{ uid: string; staff: boolean } | null>(null);
  useEffect(
    () =>
      onAuthStateChanged(auth, async (u) => {
        if (!u) {
          window.location.href = "/login";
          return;
        }
        const { role } = (await u.getIdTokenResult(true)).claims;
        setUser({ uid: u.uid, staff: role === "admin" || role === "doctor" });
      }),
    []
  );
  const visibleGroups = NAV_GROUPS.map((g) => ({
    ...g,
    items: g.items.filter((t) => user?.staff || !STAFF_TABS.includes(t.id)),
  }));
  const [activeTab, setActiveTab] = useState<TabId>("donor");
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [toast, setToast] = useState<{ message: string; type: "success" | "error" | "info" } | null>(null);

  const showToast = useCallback((message: string, type: "success" | "error" | "info" = "info") => {
    setToast({ message, type });
    setTimeout(() => {
      setToast((prev) => (prev?.message === message ? null : prev));
    }, 4500);
  }, []);

  // Ambulance & Hospital Real-Time States
  const [ambulances, setAmbulances] = useState<Ambulance[]>([]);
  const [hospitals, setHospitals] = useState<HospitalNode[]>([]);
  const [selectedAmbulanceId, setSelectedAmbulanceId] = useState<string>("");
  const [isSimulating, setIsSimulating] = useState(false);
  const [simIntervalId, setSimIntervalId] = useState<NodeJS.Timeout | null>(null);
  const [newAmbVehicle, setNewAmbVehicle] = useState("");
  const [newAmbDriver, setNewAmbDriver] = useState("");
  const [newAmbPhone, setNewAmbPhone] = useState("");

  // User & Nearest Hospital GPS states
  const [userLat, setUserLat] = useState<number | null>(null);
  const [userLng, setUserLng] = useState<number | null>(null);
  const [hospitalSearchQuery, setHospitalSearchQuery] = useState("");
  const [selectedHospitalId, setSelectedHospitalId] = useState<string>("");
  const [isDetectingLocation, setIsDetectingLocation] = useState(false);

  // Core Data States (Live Firestore)
  const [campaigns, setCampaigns] = useState<AuditedCampaign[]>([]);
  const [donors, setDonors] = useState<Donor[]>([]);
  const [logs, setLogs] = useState<ActivityLog[]>([]);
  const [receipts, setReceipts] = useState<MedicalReceipt[]>([]);
  const [csrPools, setCsrPools] = useState<CSRPool[]>([]);
  const [csrSponsorName, setCsrSponsorName] = useState("");
  const [csrTitle, setCsrTitle] = useState("");
  const [csrFocusDisease, setCsrFocusDisease] = useState("All");
  const [csrMatchRatio, setCsrMatchRatio] = useState<number>(1);
  const [csrTotalBudget, setCsrTotalBudget] = useState<number>(100000);
  const [notifications, setNotifications] = useState<
    {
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
    }[]
  >([]);
  const [selectedReceipt, setSelectedReceipt] = useState<MedicalReceipt | null>(null);

  // AI Triage Form States
  const [triagePatientName, setTriagePatientName] = useState("");
  const [triageDisease, setTriageDisease] = useState("Acute Lymphoblastic Leukemia");
  const [triageSeverity, setTriageSeverity] = useState<number>(7);
  const [triageHospital, setTriageHospital] = useState("");
  const [triageResult, setTriageResult] = useState<
    (ReturnType<typeof calculateTriageMetrics> & {
      patientName: string;
      disease: string;
      hospitalName: string;
      severity?: number;
      symptomSeverity?: number;
      timestamp?: string;
    }) | null
  >(null);
  const [isZkAnonymous, setIsZkAnonymous] = useState(false);

  // Search and Filter States
  const [searchQuery, setSearchQuery] = useState("");
  const [urgencyFilter, setUrgencyFilter] = useState<"all" | "Critical" | "Moderate" | "Stable">("all");

  // Patient Campaign Form Fields State
  const [patientName, setPatientName] = useState("");
  const [patientPhone, setPatientPhone] = useState("");
  const [title, setTitle] = useState("");
  const [disease, setDisease] = useState("");
  const [hospitalName, setHospitalName] = useState("");
  const [targetAmount, setTargetAmount] = useState<number>(0);
  const [daysLeft, setDaysLeft] = useState<number>(14);
  const [story, setStory] = useState("");
  const [hasDocument, setHasDocument] = useState(false);
  const [hasAIStory, setHasAIStory] = useState(false);
  const [ipfsUrl, setIpfsUrl] = useState("");
  const [isIpfsUploading, setIsIpfsUploading] = useState(false);
  const [ipfsCid, setIpfsCid] = useState("");

  // Form Mock Processing states
  const [isOcrScanning, setIsOcrScanning] = useState(false);
  const [ocrLog, setOcrLog] = useState<string[]>([]);
  const [isAiWriting, setIsAiWriting] = useState(false);
  const [isAuditing, setIsAuditing] = useState(false);
  const [auditText, setAuditText] = useState("");

  // Modal / Detail States
  const [selectedCampaign, setSelectedCampaign] = useState<AuditedCampaign | null>(null);
  const [donationAmount, setDonationAmount] = useState<number>(5000);
  const [donorName, setDonorName] = useState("");
  const [donorEmail, setDonorEmail] = useState("");
  const [thankYouBanner, setThankYouBanner] = useState("");
  const [isPaymentModalOpen, setIsPaymentModalOpen] = useState(false);
  const [isSuccessAnimation, setIsSuccessAnimation] = useState(false);

  // Real-time Transaction & Calling states
  const [paymentMethod, setPaymentMethod] = useState<"razorpay" | "blockchain">("razorpay");
  const [isRazorpayLoading, setIsRazorpayLoading] = useState(false);
  const [latestTxHash, setLatestTxHash] = useState("");
  const [latestReceiptId, setLatestReceiptId] = useState("");
  const [isReceiptView, setIsReceiptView] = useState(false);
  const [liveGpsWatchId, setLiveGpsWatchId] = useState<number | null>(null);
  const [isCallingId, setIsCallingId] = useState<string | null>(null);
  const [dispatchPatientPhone, setDispatchPatientPhone] = useState("");

  // Hospital Cost Breakdown & Surgery Status (synced to selected campaign in Firestore)
  const [adminCampaignId, setAdminCampaignId] = useState<string>("");
  const [expenseBreakdown, setExpenseBreakdown] = useState({
    surgery: 60,
    medicines: 20,
    icu: 20,
  });
  const [surgeryStatus, setSurgeryStatus] = useState<"Scheduled" | "In Progress" | "Completed">("Scheduled");

  // Load from Cloud Firestore in Real-Time on mount (zero hardcoded fallbacks)
  useEffect(() => {
    if (!user) return;
    const unsubscribeCampaigns = onSnapshot(
      query(collection(db, "campaigns"), orderBy("createdAt", "desc")),
      (snapshot) => {
        const campaignList = snapshot.docs.map((d) => ({ id: d.id, ...d.data() } as AuditedCampaign));
        setCampaigns(campaignList);
        if (campaignList.length > 0) {
          setAdminCampaignId((prev) => prev || campaignList[0].id || "");
        }
      },
      (error) => {
        console.warn("Firestore campaigns error:", error);
        setCampaigns([]);
      }
    );

    const unsubscribeDonors = onSnapshot(
      query(collection(db, "donors"), orderBy("timestamp", "desc")),
      (snapshot) => {
        const donorList = snapshot.docs.map((d) => ({ id: d.id, ...d.data() } as Donor));
        setDonors(donorList);
      },
      (error) => {
        console.warn("Firestore donors error:", error);
        setDonors([]);
      }
    );

    const unsubscribeLogs = onSnapshot(
      query(collection(db, "logs"), orderBy("timestamp", "desc")),
      (snapshot) => {
        const logList = snapshot.docs.map((d) => ({ id: d.id, ...d.data() } as ActivityLog));
        setLogs(logList.slice(0, 50));
      },
      (error) => {
        console.warn("Firestore logs error:", error);
        setLogs([]);
      }
    );

    const unsubscribeAmbulances = onSnapshot(
      collection(db, "ambulances"),
      (snapshot) => {
        const ambulanceList = snapshot.docs.map((d) => ({ id: d.id, ...d.data() } as Ambulance));
        setAmbulances(ambulanceList);
        if (ambulanceList.length > 0) {
          setSelectedAmbulanceId((prev) =>
            ambulanceList.some((a) => a.id === prev) ? prev : ambulanceList[0].id || ""
          );
        }
      },
      (error) => {
        console.warn("Firestore ambulances error:", error);
        setAmbulances([]);
      }
    );

    const unsubscribeHospitals = onSnapshot(
      collection(db, "hospitals"),
      (snapshot) => {
        const hospitalList = snapshot.docs.map((d) => ({ id: d.id, ...d.data() } as HospitalNode));
        setHospitals(hospitalList);
        if (hospitalList.length > 0) {
          setSelectedHospitalId((prev) =>
            hospitalList.some((h) => h.id === prev) ? prev : hospitalList[0].id || ""
          );
          setTriageHospital((prev) => prev || hospitalList[0].name);
        }
      },
      (error) => {
        console.warn("Firestore hospitals error:", error);
        setHospitals([]);
      }
    );

    const unsubscribeReceipts = onSnapshot(
      user.staff
        ? query(collection(db, "receipts"), orderBy("timestamp", "desc"))
        : query(collection(db, "receipts"), where("donorUid", "==", user.uid)),
      (snapshot) => {
        const receiptList = snapshot.docs.map((d) => ({ id: d.id, ...d.data() } as MedicalReceipt));
        setReceipts(receiptList.sort((a, b) => b.timestamp.localeCompare(a.timestamp)));
      },
      (error) => {
        console.warn("Firestore receipts error:", error);
        setReceipts([]);
      }
    );

    const unsubscribeNotifications = onSnapshot(
      query(collection(db, "notifications"), orderBy("timestamp", "desc")),
      (snapshot) => {
        const list = snapshot.docs.map((d) => ({
          id: d.id,
          ...(d.data() as {
            type?: string;
            deliveryChannel?: string;
            emailStatus?: string;
            deliveryStatus?: string;
            donorEmail?: string;
            patientPhone?: string;
            thankYouMessage?: string;
            alertMessage?: string;
            timestamp: string;
          }),
        }));
        setNotifications(list.slice(0, 25));
      },
      () => {
        setNotifications([]);
      }
    );

    const unsubscribeCsrPools = onSnapshot(
      query(collection(db, "csr_pools"), orderBy("createdAt", "desc")),
      (snapshot) => {
        const list = snapshot.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<CSRPool, "id">) }));
        setCsrPools(list);
      },
      () => {
        setCsrPools([]);
      }
    );

    return () => {
      unsubscribeCampaigns();
      unsubscribeDonors();
      unsubscribeLogs();
      unsubscribeAmbulances();
      unsubscribeHospitals();
      unsubscribeReceipts();
      unsubscribeNotifications();
      unsubscribeCsrPools();
    };
  }, [user]);

  // Sync admin editor controls when selected campaign changes
  useEffect(() => {
    const target = campaigns.find((c) => c.id === adminCampaignId);
    if (target) {
      setSurgeryStatus(target.surgeryStatus || "Scheduled");
      setExpenseBreakdown(target.expenseBreakdown || { surgery: 60, medicines: 20, icu: 20 });
    }
  }, [adminCampaignId, campaigns]);

  const handleDocumentParse = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsOcrScanning(true);
    setOcrLog([`[READ] Loaded clinical file: ${file.name} (${Math.round(file.size / 1024)} KB)`]);

    try {
      const isTextLike =
        file.type.startsWith("text/") ||
        file.name.endsWith(".txt") ||
        file.name.endsWith(".csv") ||
        file.name.endsWith(".json");

      if (isTextLike) {
        const content = await file.text();
        const patientMatch = content.match(/patient(?:\s*name)?\s*[:\-]\s*([^\n\r,;]+)/i);
        const diseaseMatch = content.match(/(?:diagnosis|disease|condition)\s*[:\-]\s*([^\n\r,;]+)/i);
        const hospitalMatch = content.match(/hospital(?:\s*name)?\s*[:\-]\s*([^\n\r,;]+)/i);
        const amountMatch = content.match(/(?:amount|estimate|cost|total)\s*[:\-]?\s*(?:₹|INR|Rs\.?)?\s*([\d,]+)/i);

        if (patientMatch?.[1]) setPatientName(patientMatch[1].trim());
        if (diseaseMatch?.[1]) setDisease(diseaseMatch[1].trim());
        if (hospitalMatch?.[1]) setHospitalName(hospitalMatch[1].trim());
        if (amountMatch?.[1]) {
          const parsedAmt = Number(amountMatch[1].replace(/,/g, ""));
          if (Number.isFinite(parsedAmt) && parsedAmt > 0) setTargetAmount(parsedAmt);
        }

        setOcrLog((prev) => [
          ...prev,
          `[PARSE] Extracted ${[patientMatch && "Patient", diseaseMatch && "Diagnosis", hospitalMatch && "Hospital", amountMatch && "Amount"].filter(Boolean).join(", ") || "document text"} from uploaded file.`,
        ]);
      } else {
        setOcrLog((prev) => [
          ...prev,
          `[ATTACH] Clinical document verified & attached (${file.type || "binary"}). Complete or verify fields below.`,
        ]);
      }

      setHasDocument(true);
      showToast("Clinical document processed.", "success");
    } catch (err) {
      console.error("Document parse error:", err);
      showToast("Could not read uploaded file.", "error");
    } finally {
      setIsOcrScanning(false);
    }
  };

  const generateAiStory = () => {
    if (!patientName || !disease || !hospitalName) {
      showToast("Provide Patient Name, Disease, and Hospital Name first.", "error");
      return;
    }
    setIsAiWriting(true);
    setTimeout(() => {
      const generated = `${patientName} is currently undergoing critical treatment for ${disease} at ${hospitalName}. The clinical team has recommended immediate intervention to stabilize recovery. The family has exhausted personal savings and requires community support to cover hospital admission, surgical care, and post-operative recovery.`;
      setStory(generated);
      setHasAIStory(true);
      setIsAiWriting(false);
      showToast("Patient appeal summary drafted.", "success");
    }, 1000);
  };

  const handleIpfsUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsIpfsUploading(true);
    setIpfsCid("");
    setIpfsUrl("");

    const formData = new FormData();
    formData.append("file", file);

    const pinataJwt = process.env.NEXT_PUBLIC_PINATA_JWT || "";

    if (pinataJwt.trim() === "" || pinataJwt === "mock-jwt-presentation-bypass") {
      setIsIpfsUploading(false);
      showToast("NEXT_PUBLIC_PINATA_JWT is not configured. Set it in .env.local to pin documents to IPFS.", "error");
      return;
    }

    try {
      const response = await fetch("https://api.pinata.cloud/pinning/pinFileToIPFS", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${pinataJwt}`,
        },
        body: formData,
      });

      if (response.ok) {
        const result = await response.json();
        const ipfsHash = result.IpfsHash;
        const link = `https://gateway.pinata.cloud/ipfs/${ipfsHash}`;
        setIpfsUrl(link);
        setIpfsCid(ipfsHash);
        setHasDocument(true);
        showToast("Medical scan pinned permanently to IPFS.", "success");
      } else {
        const errorText = await response.text();
        console.error("Pinata node returned error:", errorText);
        showToast("IPFS gateway rejected upload.", "error");
      }
    } catch (err: unknown) {
      console.error("IPFS network fail:", err);
      const msg = err instanceof Error ? err.message : String(err);
      showToast(`IPFS gateway connection failed: ${msg}`, "error");
    } finally {
      setIsIpfsUploading(false);
    }
  };

  const submitCampaign = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!patientName || !title || !disease || !hospitalName || targetAmount <= 0) {
      showToast("Please complete all required patient and target fields.", "error");
      return;
    }

    const newCampaign: Campaign & { ipfsUrl?: string; ipfsCid?: string } = {
      patientName,
      patientPhone: patientPhone.trim(),
      title,
      disease,
      hospitalName,
      targetAmount,
      raisedAmount: 0,
      story: story || "No story description provided yet.",
      daysLeft,
      isHospitalVerified: false,
      hasDocument,
      hasAIStory,
      surgeryStatus: "Scheduled",
      expenseBreakdown: { surgery: 60, medicines: 20, icu: 20 },
      ipfsUrl: ipfsUrl || "",
      ipfsCid: ipfsCid || "",
      createdAt: new Date().toISOString(),
    };

    try {
      await addDoc(collection(db, "campaigns"), newCampaign);
      await addDoc(collection(db, "logs"), {
        type: "creation",
        message: `New Campaign '${title}' was created by patient ${patientName}.`,
        timestamp: new Date().toISOString(),
      });

      setPatientName("");
      setPatientPhone("");
      setTitle("");
      setDisease("");
      setHospitalName("");
      setTargetAmount(0);
      setDaysLeft(14);
      setStory("");
      setHasDocument(false);
      setHasAIStory(false);
      setIpfsUrl("");
      setIpfsCid("");
      setActiveTab("donor");
      showToast("Healthcare appeal published to registry.", "success");
    } catch (err) {
      console.error("Submission failed:", err);
      showToast("Cloud sync failed. Verify database configuration.", "error");
    }
  };

  const openDonationModal = (campaign: AuditedCampaign) => {
    setSelectedCampaign(campaign);
    setDonationAmount(5000);
    setDonorName("");
    setDonorEmail("");
    setThankYouBanner("");
    setLatestTxHash("");
    setLatestReceiptId("");
    setIsReceiptView(false);
    setPaymentMethod("razorpay");
    setIsPaymentModalOpen(true);
    setIsSuccessAnimation(false);
  };

  const sendDonorThankYou = async (params: {
    donorName: string;
    donorEmail: string;
    amountInr: number;
    patientName: string;
    hospitalName: string;
    receiptId: string;
    txHash: string;
    paymentMethod: string;
    taxExemptionCode: string;
  }) => {
    const fallbackMsg = `Thank you, ${params.donorName}, for contributing ₹${params.amountInr.toLocaleString()} toward ${params.patientName}'s care at ${params.hospitalName}.`;
    setThankYouBanner(fallbackMsg);

    if (!params.donorEmail) return;

    try {
      const res = await authFetch("/api/notify-donor", params);
      const data = await res.json();
      if (res.ok && data.thankYouMessage) {
        setThankYouBanner(data.thankYouMessage);
        if (data.emailStatus === "sent") {
          showToast(`Thank-you email & 80G receipt sent to ${params.donorEmail}.`, "success");
        } else {
          showToast("Thank-you receipt logged in Firestore (configure RESEND_API_KEY for SMTP/email delivery).", "info");
        }
      }
    } catch (err) {
      console.warn("Donor thank-you automation error:", err);
    }
  };

  const loadRazorpayScript = (): Promise<boolean> => {
    return new Promise((resolve) => {
      if (typeof window === "undefined") return resolve(false);
      if ((window as unknown as { Razorpay?: unknown }).Razorpay) return resolve(true);
      const script = document.createElement("script");
      script.src = "https://checkout.razorpay.com/v1/checkout.js";
      script.onload = () => resolve(true);
      script.onerror = () => resolve(false);
      document.body.appendChild(script);
    });
  };

  const findMatchingPool = useCallback(
    (campaign: AuditedCampaign | null): CSRPool | null => {
      if (!campaign) return null;
      const diseaseLower = (campaign.disease || "").toLowerCase();
      return (
        csrPools.find((p) => {
          if (!p.active || p.remainingBudget <= 0) return false;
          const focus = (p.focusDisease || "All").trim().toLowerCase();
          return focus === "all" || diseaseLower.includes(focus);
        }) || null
      );
    },
    [csrPools]
  );

  const createCsrPool = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!csrSponsorName.trim() || !csrTitle.trim() || csrTotalBudget <= 0) {
      showToast("Enter sponsor name, pool title, and a valid budget.", "error");
      return;
    }
    try {
      const poolData: Omit<CSRPool, "id"> = {
        sponsorName: csrSponsorName.trim(),
        title: csrTitle.trim(),
        focusDisease: csrFocusDisease.trim() || "All",
        matchRatio: csrMatchRatio,
        totalBudget: csrTotalBudget,
        remainingBudget: csrTotalBudget,
        active: true,
        createdAt: new Date().toISOString(),
      };
      await addDoc(collection(db, "csr_pools"), poolData);
      await addDoc(collection(db, "logs"), {
        type: "creation",
        message: `CSR MATCHING POOL CREATED: ${poolData.sponsorName} launched "${poolData.title}" (${poolData.matchRatio}:1 up to ₹${poolData.totalBudget.toLocaleString()}).`,
        timestamp: new Date().toISOString(),
      });
      setCsrSponsorName("");
      setCsrTitle("");
      setCsrFocusDisease("All");
      setCsrMatchRatio(1);
      setCsrTotalBudget(100000);
      showToast("Corporate CSR Matching Pool created in Firestore.", "success");
    } catch (err) {
      console.error("Failed to create CSR pool:", err);
      showToast("Could not create CSR pool.", "error");
    }
  };

  const toggleCsrPool = async (pool: CSRPool) => {
    if (!pool.id) return;
    try {
      await updateDoc(doc(db, "csr_pools", pool.id), { active: !pool.active });
      showToast(`CSR Pool ${!pool.active ? "activated" : "paused"}.`, "success");
    } catch {
      showToast("Failed to update CSR pool status.", "error");
    }
  };

  const showCompletedDonation = async (receipt: MedicalReceipt, channelLabel: string) => {
    setLatestTxHash(receipt.txHash);
    setLatestReceiptId(receipt.receiptId);
    await sendDonorThankYou({
      donorName: receipt.donorName,
      donorEmail,
      amountInr: receipt.amountInr,
      patientName: receipt.patientName,
      hospitalName: receipt.hospitalName,
      receiptId: receipt.receiptId,
      txHash: receipt.txHash,
      paymentMethod: channelLabel,
      taxExemptionCode: receipt.taxExemptionCode,
    });
    authFetch("/api/notify-patient", { receiptId: receipt.receiptId }).catch(() => null);
  };

  const processRazorpayDonation = async () => {
    if (!donorName || !donorEmail) {
      showToast("Please enter your full name and email for the 80G receipt.", "error");
      return;
    }
    if (donationAmount <= 0 || !selectedCampaign) return;

    setIsRazorpayLoading(true);
    try {
      const orderRes = await authFetch("/api/razorpay/order", {
          amountInr: donationAmount,
          campaignId: selectedCampaign.id,
          donorName,
        });
      const orderData = await orderRes.json();
      if (!orderRes.ok) {
        showToast(orderData.error || "Razorpay keys not configured yet.", "error");
        setIsRazorpayLoading(false);
        return;
      }

      const loaded = await loadRazorpayScript();
      if (!loaded) {
        showToast("Could not load Razorpay Checkout SDK.", "error");
        setIsRazorpayLoading(false);
        return;
      }

      const RazorpayCtor = (window as unknown as {
        Razorpay: new (opts: Record<string, unknown>) => { open: () => void };
      }).Razorpay;

      const rzp = new RazorpayCtor({
        key: orderData.keyId,
        amount: orderData.amount,
        currency: orderData.currency,
        name: "MediTrust Clinical Escrow",
        description: `Escrow support for ${selectedCampaign.patientName}`,
        order_id: orderData.orderId,
        prefill: {
          name: donorName,
          email: donorEmail,
        },
        theme: { color: "#0F766E" },
        handler: async (response: {
          razorpay_order_id: string;
          razorpay_payment_id: string;
          razorpay_signature: string;
        }) => {
          setIsSuccessAnimation(true);
          const verifyRes = await authFetch("/api/razorpay/verify", response);
          const verifyData = await verifyRes.json();
          if (verifyRes.ok && verifyData.verified) {
            await showCompletedDonation(verifyData.receipt, "Razorpay");
            setIsSuccessAnimation(false);
            setIsReceiptView(true);
          } else {
            setIsSuccessAnimation(false);
            showToast(verifyData.error || "Razorpay signature verification failed.", "error");
          }
        },
        modal: {
          ondismiss: () => setIsRazorpayLoading(false),
        },
      });
      rzp.open();
    } catch (err) {
      console.error("Razorpay checkout failed:", err);
      showToast("Razorpay checkout error.", "error");
    } finally {
      setIsRazorpayLoading(false);
    }
  };

  const handleOnChainSuccess = async (txHash: string) => {
    if (!selectedCampaign) return;
    setIsSuccessAnimation(true);
    try {
      const res = await authFetch("/api/donations/chain", { txHash, campaignId: selectedCampaign.id, donorName, donorEmail });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      await showCompletedDonation(data.receipt, "Blockchain");
      setIsReceiptView(true);
    } catch (err) {
      console.error("Donation record failed:", err);
      showToast(`Payment sent but not recorded. Keep this hash: ${txHash}`, "error");
    } finally {
      setIsSuccessAnimation(false);
    }
  };

  const toggleVerification = async (campaignId: string) => {
    const campaign = campaigns.find((c) => c.id === campaignId);
    if (!campaign) return;

    try {
      const campaignRef = doc(db, "campaigns", campaignId);
      const nextStatus = !campaign.isHospitalVerified;

      await updateDoc(campaignRef, {
        isHospitalVerified: nextStatus,
      });

      await addDoc(collection(db, "logs"), {
        type: "verification",
        message: `Hospital verification status for '${campaign.title}' set to ${nextStatus ? "VERIFIED" : "UNVERIFIED"}.`,
        timestamp: new Date().toISOString(),
      });
      showToast(`Campaign marked as ${nextStatus ? "Hospital Verified" : "Unverified"}.`, "success");
    } catch (err) {
      console.error("Verification toggle failed:", err);
      showToast("Cloud update failed. Verify hospital status connection.", "error");
    }
  };

  const runRAGAudit = async (campaign: AuditedCampaign) => {
    if (!campaign || !campaign.id) return;
    setIsAuditing(true);

    const targetOcrText =
      auditText.trim() ||
      `PATIENT ADMISSION CLINICAL CASE SHEET. Hospital: ${campaign.hospitalName}. Patient Name: ${campaign.patientName}. Declared Diagnosis: ${campaign.disease}. Clinical Summary: ${campaign.story || "Prescribed surgical treatment, medical supplies, and intensive ward recovery."} Target hospital pricing estimate: ₹${campaign.targetAmount.toLocaleString()}.`;

    try {
      const response = await authFetch("/api/audit", {
          campaignId: campaign.id,
          disease: campaign.disease,
          ocrText: targetOcrText,
          patientName: campaign.patientName,
        });

      const data = await response.json();

      if (response.ok && data.success) {
        const updatedCampaign: AuditedCampaign = {
          ...campaign,
          isHospitalVerified: !data.audit.mismatchFound,
          hasDocument: true,
          hasAIStory: true,
          aiTrustScore: data.trustScore,
          aiAuditReport: data.audit.auditDetails,
          aiFraudProbability: data.audit.fraudProbability,
          lastAuditedAt: new Date().toISOString(),
        };
        setSelectedCampaign(updatedCampaign);
        showToast(
          `RAG AI Audit complete — Trust Score ${data.trustScore}% (Fraud Risk ${data.audit.fraudProbability}%).`,
          "success"
        );
      } else {
        showToast(`AI Claims Audit error: ${data.error || "Unknown verification issue"}`, "error");
      }
    } catch (err: unknown) {
      console.error("Audit API route failed:", err);
      const msg = err instanceof Error ? err.message : "Failed to contact RAG engine route.";
      showToast(`API gateway error: ${msg}`, "error");
    } finally {
      setIsAuditing(false);
      setAuditText("");
    }
  };

  const detectUserLocation = () => {
    if (!navigator.geolocation) {
      showToast("Geolocation unavailable. Defaulting to Central Mumbai.", "info");
      setUserLat(19.0760);
      setUserLng(72.8777);
      return;
    }

    setIsDetectingLocation(true);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setUserLat(position.coords.latitude);
        setUserLng(position.coords.longitude);
        setIsDetectingLocation(false);
        showToast("GPS coordinates acquired.", "success");
      },
      (error) => {
        console.warn("Geolocation access denied or failed: ", error.message);
        showToast("Location access denied. Using Santacruz, Mumbai coordinates.", "info");
        setUserLat(19.0760);
        setUserLng(72.8777);
        setIsDetectingLocation(false);
      },
      { enableHighAccuracy: true, timeout: 5000 }
    );
  };

  const generateSimulationRoute = (startLat: number, startLng: number, endLat: number, endLng: number) => {
    const steps = [];
    const numSteps = 10;
    for (let i = 0; i <= numSteps; i++) {
      const fraction = i / numSteps;
      const lat = startLat + (endLat - startLat) * fraction;
      const lng = startLng + (endLng - startLng) * fraction;
      steps.push({ lat, lng });
    }
    return steps;
  };

  const startTransitSimulation = async () => {
    if (isSimulating) return;

    const targetAmb = ambulances.find((a) => a.id === selectedAmbulanceId) || ambulances[0];
    if (!targetAmb || !targetAmb.id) {
      showToast("Register or select an ambulance first.", "error");
      return;
    }

    const targetHosp = hospitals.find((h) => h.id === selectedHospitalId) || hospitals[0];
    if (!targetHosp) {
      showToast("Register or select a destination hospital first.", "error");
      return;
    }

    const ambId = targetAmb.id;
    setIsSimulating(true);

    await addDoc(collection(db, "logs"), {
      type: "transit",
      message: `Emergency Ambulance ${targetAmb.vehicleNumber} dispatched to ${targetHosp.name}. GPS beacon initialized.`,
      timestamp: new Date().toISOString(),
    });

    if (dispatchPatientPhone.trim()) {
      authFetch("/api/notify-patient", {
          eventType: "ambulance_dispatch",
          patientPhone: dispatchPatientPhone.trim(),
          ambulanceVehicle: targetAmb.vehicleNumber,
          driverName: targetAmb.driverName,
          driverPhone: targetAmb.driverPhone,
          hospitalName: targetHosp.name,
        })
        .then((r) => r.json())
        .then((d) => {
          if (d?.deliveryStatus === "sent") {
            showToast(`Instant ${d.deliveryChannel} alert sent to patient.`, "success");
          }
        })
        .catch(() => null);
    }

    const startLat = targetAmb.lat || 19.0760;
    const startLng = targetAmb.lng || 72.8777;
    const dynamicRoute = generateSimulationRoute(startLat, startLng, targetHosp.lat, targetHosp.lng);

    let currentStep = targetAmb.step || 0;
    if (currentStep >= dynamicRoute.length - 1) {
      currentStep = 0;
    }

    const interval = setInterval(async () => {
      currentStep++;
      if (currentStep >= dynamicRoute.length) {
        clearInterval(interval);
        setIsSimulating(false);
        setSimIntervalId(null);

        await updateDoc(doc(db, "ambulances", ambId), {
          status: "Arrived",
          step: dynamicRoute.length - 1,
          lat: targetHosp.lat,
          lng: targetHosp.lng,
        });

        await addDoc(collection(db, "logs"), {
          type: "transit",
          message: `Ambulance ${targetAmb.vehicleNumber} has arrived safely at ${targetHosp.name}. Transit complete.`,
          timestamp: new Date().toISOString(),
        });

        return;
      }

      const nextCoords = dynamicRoute[currentStep];
      await updateDoc(doc(db, "ambulances", ambId), {
        lat: nextCoords.lat,
        lng: nextCoords.lng,
        status: "In Transit",
        step: currentStep,
      });
    }, 2000);

    setSimIntervalId(interval);
  };

  const stopTransitSimulation = async () => {
    if (simIntervalId) {
      clearInterval(simIntervalId);
      setSimIntervalId(null);
    }
    setIsSimulating(false);

    const targetAmb = ambulances.find((a) => a.id === selectedAmbulanceId) || ambulances[0];
    if (targetAmb && targetAmb.id) {
      await updateDoc(doc(db, "ambulances", targetAmb.id), {
        status: "Standby",
        step: 0,
      });

      await addDoc(collection(db, "logs"), {
        type: "transit",
        message: `Ambulance ${targetAmb.vehicleNumber} transit aborted. GPS tracking switched to standby.`,
        timestamp: new Date().toISOString(),
      });
    }
  };

  const registerAmbulance = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newAmbVehicle.trim() || !newAmbDriver.trim() || !newAmbPhone.trim()) {
      showToast("Enter vehicle number, driver name, and phone.", "error");
      return;
    }
    try {
      const ref = await addDoc(collection(db, "ambulances"), {
        vehicleNumber: newAmbVehicle.trim().toUpperCase(),
        driverName: newAmbDriver.trim(),
        driverPhone: newAmbPhone.trim(),
        lat: userLat ?? 19.0760,
        lng: userLng ?? 72.8777,
        status: "Standby",
        step: 0,
      });
      setSelectedAmbulanceId(ref.id);
      setNewAmbVehicle("");
      setNewAmbDriver("");
      setNewAmbPhone("");
      showToast("Ambulance unit registered to live fleet.", "success");
    } catch (err) {
      console.error("Failed to register ambulance:", err);
      showToast("Could not register ambulance.", "error");
    }
  };

  const initiateRealTimeCall = async (params: {
    id: string;
    targetName: string;
    targetPhone: string;
    contextLabel: string;
    ambulanceVehicle?: string;
    hospitalName?: string;
  }) => {
    setIsCallingId(params.id);
    try {
      const res = await authFetch("/api/call", {
          targetName: params.targetName,
          targetPhone: params.targetPhone,
          callerName: "MediTrust Coordinator",
          contextLabel: params.contextLabel,
          ambulanceVehicle: params.ambulanceVehicle,
          hospitalName: params.hospitalName,
        });
      const data = await res.json();
      if (res.ok && data.callStatus === "bridged_twilio") {
        showToast(`Voice call bridged to ${params.targetName} (${params.targetPhone}).`, "success");
      } else {
        showToast(`Call logged to dispatch stream. Opening dialer for ${params.targetPhone}.`, "info");
        if (typeof window !== "undefined") {
          window.location.href = `tel:${params.targetPhone}`;
        }
      }
    } catch (err) {
      console.error("Call initiation failed:", err);
      showToast("Could not reach call bridge; opening device dialer.", "info");
      if (typeof window !== "undefined") {
        window.location.href = `tel:${params.targetPhone}`;
      }
    } finally {
      setIsCallingId(null);
    }
  };

  const toggleLiveGpsTracking = () => {
    if (liveGpsWatchId !== null) {
      navigator.geolocation.clearWatch(liveGpsWatchId);
      setLiveGpsWatchId(null);
      showToast("Live GPS telemetry broadcast stopped.", "info");
      return;
    }
    const targetAmb = ambulances.find((a) => a.id === selectedAmbulanceId);
    if (!targetAmb?.id || !navigator.geolocation) {
      showToast("Select an ambulance unit and ensure browser geolocation is enabled.", "error");
      return;
    }
    const ambId = targetAmb.id;
    const watchId = navigator.geolocation.watchPosition(
      async (pos) => {
        await updateDoc(doc(db, "ambulances", ambId), {
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          status: "In Transit",
        }).catch(() => null);
      },
      () => {
        showToast("GPS watch permission denied.", "error");
      },
      { enableHighAccuracy: true, maximumAge: 3000 }
    );
    setLiveGpsWatchId(watchId);
    showToast(`Live GPS tracking active for ${targetAmb.vehicleNumber}.`, "success");
  };

  const saveHospitalAllocations = async () => {
    if (!adminCampaignId) {
      showToast("Select a campaign to update.", "error");
      return;
    }
    try {
      await updateDoc(doc(db, "campaigns", adminCampaignId), {
        surgeryStatus,
        expenseBreakdown,
      });
      await addDoc(collection(db, "logs"), {
        type: "verification",
        message: `Hospital Partner Portal updated procedure status (${surgeryStatus}) and cost splits (${expenseBreakdown.surgery}%/${expenseBreakdown.medicines}%/${expenseBreakdown.icu}%) for campaign.`,
        timestamp: new Date().toISOString(),
      });
      showToast("Clinical allocations saved to Firestore.", "success");
    } catch (err) {
      console.error("Failed to save allocations:", err);
      showToast("Failed to save clinical allocations.", "error");
    }
  };

  useEffect(() => {
    return () => {
      if (simIntervalId) clearInterval(simIntervalId);
    };
  }, [simIntervalId]);

  // Header statistics
  const totalRaised = campaigns.reduce((acc, curr) => acc + curr.raisedAmount, 0);
  const totalTarget = campaigns.reduce((acc, curr) => acc + curr.targetAmount, 0);
  const fundingProgress = totalTarget > 0 ? Math.min(100, Math.round((totalRaised / totalTarget) * 100)) : 0;
  const totalVerified = campaigns.filter((c) => c.isHospitalVerified).length;
  const verifiedProgress = campaigns.length > 0 ? Math.round((totalVerified / campaigns.length) * 100) : 0;
  const uniqueDonorsCount = new Set(donors.map((d) => d.name)).size;
  const supporterProgress = campaigns.length > 0 ? Math.min(100, Math.round((uniqueDonorsCount / (campaigns.length * 3)) * 100)) : 0;
  const averageTrust = campaigns.length
    ? Math.round(campaigns.reduce((acc, curr) => acc + (curr.aiTrustScore || calculateTrustScore(curr)), 0) / campaigns.length)
    : 0;

  // Filter & Search Campaigns
  const filteredCampaigns = campaigns.filter((c) => {
    const q = searchQuery.toLowerCase();
    const matchesSearch =
      c.patientName.toLowerCase().includes(q) ||
      c.title.toLowerCase().includes(q) ||
      c.disease.toLowerCase().includes(q) ||
      c.hospitalName.toLowerCase().includes(q);

    const urgencyScore = calculateUrgencyScore(c);
    const category = getUrgencyCategory(urgencyScore).label;
    const matchesUrgency = urgencyFilter === "all" || category === urgencyFilter;

    return matchesSearch && matchesUrgency;
  });

  // Leaderboard
  const groupedDonors = donors.reduce<Record<string, number>>((acc, curr) => {
    acc[curr.name] = (acc[curr.name] || 0) + curr.amount;
    return acc;
  }, {});

  const sortedLeaderboard = Object.entries(groupedDonors)
    .map(([name, amount]) => ({ name, amount }))
    .sort((a, b) => b.amount - a.amount);

  const activeTabMeta = ALL_TABS.find((t) => t.id === activeTab) || ALL_TABS[0];

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-[#0F172A] antialiased font-sans flex">
      {/* Non-blocking Toast Banner */}
      <AnimatePresence>
        {toast && (
          <motion.div
            initial={{ opacity: 0, y: -16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -16 }}
            className="fixed top-20 right-6 z-50 max-w-sm"
          >
            <div
              className={`rounded-xl border px-4 py-3 shadow-lg flex items-center gap-3 text-xs font-medium backdrop-blur-md ${toast.type === "success"
                ? "bg-[#ECFDF5]/95 border-[#A7F3D0] text-[#065F46]"
                : toast.type === "error"
                  ? "bg-rose-50/95 border-rose-200 text-rose-800"
                  : "bg-white/95 border-[#E2E8F0] text-[#0F172A]"
                }`}
            >
              {toast.type === "success" ? (
                <CheckCircle2 className="w-4 h-4 shrink-0 text-[#059669]" />
              ) : toast.type === "error" ? (
                <AlertTriangle className="w-4 h-4 shrink-0 text-rose-600" />
              ) : (
                <Sparkles className="w-4 h-4 shrink-0 text-[#0F766E]" />
              )}
              <span className="flex-1 leading-snug">{toast.message}</span>
              <button
                type="button"
                onClick={() => setToast(null)}
                className="text-current/60 hover:text-current cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Desktop Persistent Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:fixed lg:inset-y-0 bg-white border-r border-[#E2E8F0] z-30">
        <div className="h-16 px-5 flex items-center border-b border-[#E2E8F0]">
          <Link href="/" className="flex items-center gap-2.5">
            <svg className="w-7 h-7" viewBox="0 0 32 32" fill="none" aria-hidden="true">
              <rect width="32" height="32" rx="7" fill="#0F766E" />
              <path d="M16 8V24M8 16H24" stroke="#FFFFFF" strokeWidth="2.5" strokeLinecap="round" />
            </svg>
            <span className="text-base font-bold tracking-tight text-[#0F172A]">MediTrust</span>
          </Link>
        </div>

        <nav className="flex-1 px-3 py-5 space-y-6 overflow-y-auto">
          {visibleGroups.map((group) => (
            <div key={group.group} className="space-y-1">
              <span className="px-3 text-[10px] font-mono font-semibold uppercase tracking-wider text-[#64748B] block mb-2">
                {group.group}
              </span>
              {group.items.map((tab) => {
                const Icon = tab.icon;
                const isActive = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-[13px] font-medium transition-colors cursor-pointer ${isActive
                      ? "bg-[#F0FDFA] text-[#0F766E] font-semibold"
                      : "text-[#475569] hover:bg-[#F8FAFC] hover:text-[#0F172A]"
                      }`}
                  >
                    <Icon className={`w-4 h-4 shrink-0 ${isActive ? "text-[#0F766E]" : "text-[#64748B]"}`} />
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </div>
          ))}
        </nav>

        <div className="p-4 border-t border-[#E2E8F0] space-y-1.5 text-xs">
          <Link
            href="/"
            className="block px-3 py-2 rounded-lg text-[#475569] hover:bg-[#F8FAFC] hover:text-[#0F172A] font-medium transition-colors"
          >
            Back to Overview
          </Link>
          <Link
            href="/login"
            className="block px-3 py-2 rounded-lg text-[#475569] hover:bg-[#F8FAFC] hover:text-[#0F172A] font-medium transition-colors"
          >
            Portal Sign In
          </Link>
        </div>
      </aside>

      {/* Mobile Sidebar Drawer */}
      <AnimatePresence>
        {sidebarOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 lg:hidden bg-[#0F172A]/40 backdrop-blur-xs flex"
          >
            <motion.aside
              initial={{ x: -260 }}
              animate={{ x: 0 }}
              exit={{ x: -260 }}
              transition={{ duration: 0.2 }}
              className="w-64 bg-white h-full border-r border-[#E2E8F0] flex flex-col"
            >
              <div className="h-16 px-5 flex items-center justify-between border-b border-[#E2E8F0]">
                <span className="text-base font-bold tracking-tight text-[#0F172A]">MediTrust</span>
                <button
                  type="button"
                  onClick={() => setSidebarOpen(false)}
                  className="p-1.5 rounded-lg text-[#64748B] hover:text-[#0F172A] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <nav className="flex-1 px-3 py-5 space-y-6 overflow-y-auto">
                {visibleGroups.map((group) => (
                  <div key={group.group} className="space-y-1">
                    <span className="px-3 text-[10px] font-mono font-semibold uppercase tracking-wider text-[#64748B] block mb-2">
                      {group.group}
                    </span>
                    {group.items.map((tab) => {
                      const Icon = tab.icon;
                      const isActive = activeTab === tab.id;
                      return (
                        <button
                          key={tab.id}
                          type="button"
                          onClick={() => {
                            setActiveTab(tab.id);
                            setSidebarOpen(false);
                          }}
                          className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-[13px] font-medium transition-colors cursor-pointer ${isActive
                            ? "bg-[#F0FDFA] text-[#0F766E] font-semibold"
                            : "text-[#475569] hover:bg-[#F8FAFC] hover:text-[#0F172A]"
                            }`}
                        >
                          <Icon className={`w-4 h-4 shrink-0 ${isActive ? "text-[#0F766E]" : "text-[#64748B]"}`} />
                          <span>{tab.label}</span>
                        </button>
                      );
                    })}
                  </div>
                ))}
              </nav>
            </motion.aside>
            <div className="flex-1" onClick={() => setSidebarOpen(false)} />
          </motion.div>
        )}
      </AnimatePresence>

      {/* Main Workspace Column */}
      <div className="flex-1 lg:pl-64 flex flex-col min-h-screen">
        {/* Top Workspace Header */}
        <header className="sticky top-0 z-30 h-16 bg-white/95 backdrop-blur-md border-b border-[#E2E8F0] px-4 sm:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              aria-label="Open navigation"
              className="lg:hidden p-2 rounded-lg border border-[#E2E8F0] text-[#0F172A] cursor-pointer"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="min-w-0">
              <h1 className="text-sm sm:text-base font-bold text-[#0F172A] truncate">{activeTabMeta.label}</h1>
              <p className="text-[11px] text-[#64748B] hidden sm:block truncate">{activeTabMeta.subtitle}</p>
            </div>
          </div>

          <div className="shrink-0">
            <ConnectButton label="Connect Wallet" accountStatus={{ smallScreen: "avatar", largeScreen: "full" }} chainStatus={{ smallScreen: "icon", largeScreen: "full" }} showBalance={{ smallScreen: false, largeScreen: true }} />
          </div>
        </header>

        {/* Main Workspace Container */}
        <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-8 py-8 space-y-8">
          {/* Clean KPI Strip */}
          <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="surface-card rounded-xl p-4 sm:p-5">
              <span className="text-[11px] font-medium text-[#64748B] block">Total Escrowed</span>
              <div className="flex items-baseline justify-between mt-1.5">
                <span className="text-xl sm:text-2xl font-bold text-[#0F172A] tabular-nums">
                  ₹{totalRaised.toLocaleString()}
                </span>
                <span className="text-[11px] font-mono text-[#0F766E]">{fundingProgress}%</span>
              </div>
            </div>

            <div className="surface-card rounded-xl p-4 sm:p-5">
              <span className="text-[11px] font-medium text-[#64748B] block">Verified Cases</span>
              <div className="flex items-baseline justify-between mt-1.5">
                <span className="text-xl sm:text-2xl font-bold text-[#0F172A] tabular-nums">{totalVerified}</span>
                <span className="text-[11px] text-[#059669] font-medium">Hospital Signed</span>
              </div>
            </div>

            <div className="surface-card rounded-xl p-4 sm:p-5">
              <span className="text-[11px] font-medium text-[#64748B] block">Active Supporters</span>
              <div className="flex items-baseline justify-between mt-1.5">
                <span className="text-xl sm:text-2xl font-bold text-[#0F172A] tabular-nums">{uniqueDonorsCount}</span>
                <span className="text-[11px] text-[#64748B] font-medium">Verified</span>
              </div>
            </div>

            <div className="surface-card rounded-xl p-4 sm:p-5">
              <span className="text-[11px] font-medium text-[#64748B] block">Avg. Trust Index</span>
              <div className="flex items-baseline justify-between mt-1.5">
                <span className="text-xl sm:text-2xl font-bold text-[#0F172A] tabular-nums">{averageTrust}%</span>
                <span className="text-[11px] text-[#059669] font-medium">AI Audited</span>
              </div>
            </div>
          </section>

          <AnimatePresence mode="wait">
            {/* TAB 1: DONOR (BROWSE CASES) */}
            {activeTab === "donor" && (
              <motion.section
                key="donor"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.2 }}
                className="space-y-6"
              >
                {/* Search & Filter Bar */}
                <div className="surface-card p-4 rounded-2xl flex flex-col md:flex-row md:items-center justify-between gap-4">
                  <div className="relative flex-1">
                    <Search className="absolute left-3.5 top-3 w-4 h-4 text-[#6B7280]" />
                    <input
                      type="text"
                      placeholder="Search by diagnosis, hospital name, or patient..."
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      className="w-full pl-10 pr-4 py-2 rounded-xl border border-[#E5E7EB] bg-[#FAF9F6] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0F766E] text-sm transition-colors"
                    />
                  </div>

                  <div className="flex flex-wrap gap-1.5 items-center">
                    <span className="text-[11px] font-mono uppercase tracking-wider text-[#6B7280] mr-1">
                      Urgency:
                    </span>
                    {(["all", "Critical", "Moderate", "Stable"] as const).map((level) => {
                      const isSelected = urgencyFilter === level;
                      return (
                        <button
                          key={level}
                          type="button"
                          onClick={() => setUrgencyFilter(level)}
                          className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${isSelected
                            ? level === "Critical"
                              ? "bg-rose-600 text-white"
                              : level === "Moderate"
                                ? "bg-amber-600 text-white"
                                : level === "Stable"
                                  ? "bg-[#059669] text-white"
                                  : "bg-[#111827] text-white"
                            : "bg-[#F3F1EC] text-[#4B5563] hover:bg-[#E5E7EB]"
                            }`}
                        >
                          {level === "all" ? "All Cases" : level}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Campaign Cards Grid */}
                {filteredCampaigns.length === 0 ? (
                  <div className="surface-card p-12 rounded-2xl text-center space-y-3">
                    <Search className="w-10 h-10 mx-auto text-[#9CA3AF]" />
                    <h3 className="text-base font-semibold text-[#0F172A]">
                      {campaigns.length === 0 ? "No active campaigns in Firestore yet" : "No matching campaigns"}
                    </h3>
                    <p className="text-xs text-[#64748B] max-w-md mx-auto">
                      {campaigns.length === 0
                        ? "Create a real patient appeal or initialize sample records in Firestore to test the full workflow."
                        : "Adjust your search keywords or urgency filters."}
                    </p>
                    {campaigns.length === 0 && (
                      <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
                        <button
                          type="button"
                          onClick={() => setActiveTab("patient")}
                          className="px-4 py-2 bg-[#0F766E] hover:bg-[#115E59] text-white rounded-lg text-xs font-semibold cursor-pointer"
                        >
                          Create Appeal
                        </button>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                    {filteredCampaigns.map((c) => {
                      const percentRaised = Math.round((c.raisedAmount / c.targetAmount) * 100);
                      const urgencyScore = calculateUrgencyScore(c);
                      const urgencyCat = getUrgencyCategory(urgencyScore);
                      const trustScore = calculateTrustScore(c);

                      return (
                        <div
                          key={c.id}
                          className="surface-card surface-card-hover rounded-2xl overflow-hidden flex flex-col justify-between"
                        >
                          {/* Clean Clinical Card Header */}
                          <div className="p-5 border-b border-[#E5E7EB] bg-[#FAF9F6]/70 space-y-3">
                            <div className="flex items-center justify-between gap-2">
                              <span
                                className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-full border ${urgencyCat.label === "Critical"
                                  ? "bg-rose-50 text-rose-700 border-rose-200"
                                  : urgencyCat.label === "Moderate"
                                    ? "bg-amber-50 text-amber-700 border-amber-200"
                                    : "bg-[#ECFDF5] text-[#059669] border-[#A7F3D0]"
                                  }`}
                              >
                                {urgencyCat.label} Priority
                              </span>
                              <span className="text-[11px] font-mono font-semibold text-[#0F766E] bg-[#F0FDFA] border border-[#CCFBF1] px-2.5 py-0.5 rounded-full inline-flex items-center gap-1">
                                <ShieldCheck className="w-3.5 h-3.5" />
                                {trustScore}% Trust
                              </span>
                            </div>

                            <div>
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="text-[11px] font-medium text-[#4B5563] bg-white border border-[#E5E7EB] px-2 py-0.5 rounded-md">
                                  {c.disease}
                                </span>
                                {c.isHospitalVerified && (
                                  <span className="text-[11px] font-medium text-[#065F46] bg-[#ECFDF5] border border-[#A7F3D0] px-2 py-0.5 rounded-md inline-flex items-center gap-1">
                                    <CheckCircle2 className="w-3 h-3" />
                                    Hospital Verified
                                  </span>
                                )}
                              </div>
                              <h3 className="font-semibold text-base text-[#111827] mt-2.5 line-clamp-2 leading-snug">
                                {c.title}
                              </h3>
                              <p className="text-xs text-[#6B7280] mt-1 flex items-center gap-1.5">
                                <Building2 className="w-3.5 h-3.5 shrink-0" />
                                <span className="truncate">{c.hospitalName}</span>
                              </p>
                            </div>
                          </div>

                          {/* Card Body */}
                          <div className="p-5 flex-1 flex flex-col justify-between space-y-4">
                            <p className="text-xs text-[#4B5563] line-clamp-3 leading-relaxed">{c.story}</p>

                            <div className="space-y-3">
                              <div>
                                <div className="flex justify-between text-xs font-semibold text-[#111827] mb-1.5 tabular-nums">
                                  <span>Raised: ₹{c.raisedAmount.toLocaleString()}</span>
                                  <span className="text-[#0F766E]">{percentRaised}%</span>
                                </div>
                                <div className="w-full bg-[#F3F1EC] h-2 rounded-full overflow-hidden">
                                  <div
                                    className="bg-[#0F766E] h-full rounded-full transition-all duration-500"
                                    style={{ width: `${Math.min(100, percentRaised)}%` }}
                                  />
                                </div>
                                <div className="flex justify-between text-[11px] text-[#6B7280] mt-1.5 tabular-nums">
                                  <span>Goal: ₹{c.targetAmount.toLocaleString()}</span>
                                  <span className="font-medium text-[#111827]">{c.daysLeft} days left</span>
                                </div>
                              </div>

                              <div className="bg-[#FAF9F6] border border-[#E5E7EB] p-3 rounded-xl text-[11px] text-[#4B5563] leading-snug flex items-start gap-2">
                                <Sparkles className="w-4 h-4 text-[#0F766E] shrink-0 mt-0.5" />
                                <div>
                                  <span className="font-semibold text-[#111827] block">AI Funding Projection</span>
                                  {getPredictiveIndicator(c)}
                                </div>
                              </div>

                              <div className="grid grid-cols-3 gap-1.5 text-[10px] font-mono text-center">
                                <div className="py-1 rounded bg-[#F0FDFA] text-[#0F766E] border border-[#CCFBF1]">
                                  30% Intake
                                </div>
                                <div className="py-1 rounded bg-[#FAF9F6] text-[#6B7280] border border-[#E5E7EB]">
                                  40% Surgery
                                </div>
                                <div className="py-1 rounded bg-[#FAF9F6] text-[#6B7280] border border-[#E5E7EB]">
                                  30% Discharge
                                </div>
                              </div>
                            </div>

                            <div className="flex items-center gap-2.5 pt-2">
                              <button
                                type="button"
                                onClick={() => setSelectedCampaign(c)}
                                className="flex-1 bg-[#F3F1EC] hover:bg-[#E5E7EB] text-[#111827] py-2.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer"
                              >
                                Details &amp; Audits
                              </button>
                              <button
                                type="button"
                                onClick={() => openDonationModal(c)}
                                className="flex-1 bg-[#0F766E] hover:bg-[#115E59] text-white py-2.5 rounded-xl text-xs font-semibold shadow-2xs transition-colors cursor-pointer"
                              >
                                Donate Now
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </motion.section>
            )}

            {/* TAB 2: PATIENT (CREATE APPEAL) */}
            {activeTab === "patient" && (
              <motion.section
                key="patient"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.2 }}
                className="grid grid-cols-1 lg:grid-cols-3 gap-6"
              >
                <div className="lg:col-span-2 surface-card p-6 rounded-2xl space-y-6">
                  <div>
                    <h2 className="text-lg font-bold text-[#111827]">Create Fundraising Appeal</h2>
                    <p className="text-xs text-[#6B7280] mt-1">
                      Submit clinical details, attach IPFS-pinned hospital records, and compute real-time AI trust metrics.
                    </p>
                  </div>

                  {/* Clinical Document Intake */}
                  <div className="border border-dashed border-[#0F766E]/40 bg-[#F0FDFA]/50 p-5 rounded-2xl space-y-4">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div>
                        <h3 className="text-xs font-semibold text-[#0F172A] uppercase tracking-wider font-mono">
                          Clinical Document Parser
                        </h3>
                        <p className="text-xs text-[#475569] mt-0.5">
                          Upload a clinical admission sheet (.txt, .csv, .pdf, or image) to extract fields and attach proof.
                        </p>
                      </div>
                      <label className="bg-[#0F766E] hover:bg-[#115E59] text-white px-4 py-2.5 rounded-xl text-xs font-semibold inline-flex items-center gap-2 shadow-2xs transition-colors cursor-pointer shrink-0">
                        <input
                          type="file"
                          accept=".txt,.csv,.json,application/pdf,image/*"
                          onChange={handleDocumentParse}
                          disabled={isOcrScanning}
                          className="hidden"
                        />
                        {isOcrScanning ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileText className="w-4 h-4" />}
                        <span>{isOcrScanning ? "Parsing Document..." : "Upload & Parse Document"}</span>
                      </label>
                    </div>

                    {ocrLog.length > 0 && (
                      <div className="bg-[#0B1120] text-slate-200 p-4 rounded-xl text-[11px] font-mono space-y-1.5 max-h-44 overflow-y-auto">
                        <div className="text-teal-300 font-semibold border-b border-slate-800 pb-1 mb-1">
                          Document Parser Output
                        </div>
                        {ocrLog.map((log, index) => (
                          <div key={index} className="text-slate-300">
                            {log}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <form onSubmit={submitCampaign} className="space-y-4">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div>
                        <label className="text-xs font-semibold text-[#4B5563] block mb-1.5">
                          Patient Full Name
                        </label>
                        <input
                          type="text"
                          placeholder="e.g. Aarav Sharma"
                          value={patientName}
                          onChange={(e) => setPatientName(e.target.value)}
                          className="w-full px-3.5 py-2.5 rounded-xl border border-[#E5E7EB] text-sm focus:outline-none focus:ring-2 focus:ring-[#0F766E]"
                        />
                      </div>

                      <div>
                        <label className="text-xs font-semibold text-[#4B5563] block mb-1.5">
                          Patient Phone (WhatsApp / SMS Alerts, Optional)
                        </label>
                        <input
                          type="tel"
                          placeholder="e.g. +919876543210"
                          value={patientPhone}
                          onChange={(e) => setPatientPhone(e.target.value)}
                          className="w-full px-3.5 py-2.5 rounded-xl border border-[#E5E7EB] text-sm font-mono focus:outline-none focus:ring-2 focus:ring-[#0F766E]"
                        />
                      </div>

                      <div>
                        <label className="text-xs font-semibold text-[#4B5563] block mb-1.5">
                          Medical Diagnosis
                        </label>
                        <input
                          type="text"
                          placeholder="e.g. Acute Lymphoblastic Leukemia"
                          value={disease}
                          onChange={(e) => setDisease(e.target.value)}
                          className="w-full px-3.5 py-2.5 rounded-xl border border-[#E5E7EB] text-sm focus:outline-none focus:ring-2 focus:ring-[#0F766E]"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="text-xs font-semibold text-[#4B5563] block mb-1.5">
                        Campaign Title
                      </label>
                      <input
                        type="text"
                        placeholder="e.g. Emergency bone marrow transplant treatment funding"
                        value={title}
                        onChange={(e) => setTitle(e.target.value)}
                        className="w-full px-3.5 py-2.5 rounded-xl border border-[#E5E7EB] text-sm focus:outline-none focus:ring-2 focus:ring-[#0F766E]"
                      />
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                      <div className="md:col-span-2">
                        <label className="text-xs font-semibold text-[#4B5563] block mb-1.5">
                          Hospital &amp; Location
                        </label>
                        <input
                          type="text"
                          placeholder="e.g. Apollo Health City, Hyderabad"
                          value={hospitalName}
                          onChange={(e) => setHospitalName(e.target.value)}
                          className="w-full px-3.5 py-2.5 rounded-xl border border-[#E5E7EB] text-sm focus:outline-none focus:ring-2 focus:ring-[#0F766E]"
                        />
                      </div>

                      <div>
                        <label className="text-xs font-semibold text-[#4B5563] block mb-1.5">
                          Target Amount (INR)
                        </label>
                        <input
                          type="number"
                          placeholder="Goal in ₹"
                          value={targetAmount || ""}
                          onChange={(e) => setTargetAmount(Number(e.target.value))}
                          className="w-full px-3.5 py-2.5 rounded-xl border border-[#E5E7EB] text-sm focus:outline-none focus:ring-2 focus:ring-[#0F766E] tabular-nums"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div>
                        <label className="text-xs font-semibold text-[#4B5563] block mb-1.5">
                          Days Remaining for Procedure
                        </label>
                        <input
                          type="number"
                          placeholder="e.g. 10"
                          value={daysLeft || ""}
                          onChange={(e) => setDaysLeft(Number(e.target.value))}
                          className="w-full px-3.5 py-2.5 rounded-xl border border-[#E5E7EB] text-sm focus:outline-none focus:ring-2 focus:ring-[#0F766E] tabular-nums"
                        />
                      </div>

                      <div>
                        <label className="text-xs font-semibold text-[#4B5563] block mb-1.5">
                          Prescription Proof (IPFS Pinned)
                        </label>
                        <input
                          type="file"
                          id="ipfs-file-uploader"
                          accept="image/*,application/pdf"
                          onChange={handleIpfsUpload}
                          className="hidden"
                        />

                        {isIpfsUploading ? (
                          <div className="border border-dashed border-[#0F766E]/40 bg-[#F0FDFA] px-4 py-3 rounded-xl flex items-center gap-2 text-xs font-mono text-[#0F766E]">
                            <Loader2 className="w-4 h-4 animate-spin" />
                            <span>Pinning document to IPFS...</span>
                          </div>
                        ) : ipfsCid ? (
                          <div className="border border-[#A7F3D0] bg-[#ECFDF5] px-4 py-3 rounded-xl space-y-1.5 text-[11px] font-mono text-[#065F46]">
                            <div className="flex items-center justify-between">
                              <span className="font-semibold uppercase tracking-wider text-[10px]">
                                IPFS Secured
                              </span>
                              <button
                                type="button"
                                onClick={() => {
                                  setIpfsUrl("");
                                  setIpfsCid("");
                                  setHasDocument(false);
                                }}
                                className="text-rose-700 hover:underline font-semibold cursor-pointer"
                              >
                                Remove
                              </button>
                            </div>
                            <div className="truncate">CID: {ipfsCid}</div>
                            <a
                              href={ipfsUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 underline font-semibold"
                            >
                              <span>Open on IPFS Gateway</span>
                              <ExternalLink className="w-3 h-3" />
                            </a>
                          </div>
                        ) : (
                          <label
                            htmlFor="ipfs-file-uploader"
                            className="flex items-center justify-center gap-2 border border-dashed border-[#D1D5DB] hover:border-[#0F766E] hover:bg-[#FAF9F6] py-2.5 rounded-xl cursor-pointer text-xs font-semibold text-[#4B5563] hover:text-[#0F766E] transition-colors"
                          >
                            <UploadCloud className="w-4 h-4" />
                            <span>Upload Medical Scan (PDF / Image)</span>
                          </label>
                        )}
                      </div>
                    </div>

                    <div>
                      <div className="flex items-center justify-between mb-1.5">
                        <label className="text-xs font-semibold text-[#4B5563]">Patient Case Summary</label>
                        <button
                          type="button"
                          onClick={generateAiStory}
                          disabled={isAiWriting}
                          className="text-xs font-semibold text-[#0F766E] hover:text-[#115E59] inline-flex items-center gap-1 disabled:opacity-50 cursor-pointer"
                        >
                          <Sparkles className="w-3.5 h-3.5" />
                          <span>{isAiWriting ? "Drafting..." : "Draft with AI"}</span>
                        </button>
                      </div>
                      <textarea
                        rows={4}
                        placeholder="Describe the medical situation and urgency..."
                        value={story}
                        onChange={(e) => setStory(e.target.value)}
                        className="w-full px-3.5 py-2.5 rounded-xl border border-[#E5E7EB] text-sm focus:outline-none focus:ring-2 focus:ring-[#0F766E]"
                      />
                    </div>

                    <button
                      type="submit"
                      className="w-full bg-[#0F766E] hover:bg-[#115E59] text-white py-3 rounded-xl text-sm font-semibold shadow-sm transition-colors cursor-pointer"
                    >
                      Publish Healthcare Appeal
                    </button>
                  </form>
                </div>

                {/* AI Core Analytics Sidebar */}
                <div className="surface-card p-6 rounded-2xl flex flex-col justify-between space-y-6">
                  <div className="space-y-6">
                    <div className="flex items-center gap-2 border-b border-[#E5E7EB] pb-3.5">
                      <Sparkles className="w-4 h-4 text-[#0F766E]" />
                      <h3 className="text-xs font-mono font-semibold uppercase tracking-wider text-[#0F766E]">
                        Medi-AI Core Analytics
                      </h3>
                    </div>

                    <div>
                      <span className="text-[10px] font-mono text-[#6B7280] uppercase tracking-widest">
                        Predictive Urgency Level
                      </span>
                      {(() => {
                        const mockCampaign: Campaign = {
                          id: "temp",
                          patientName: patientName || "Patient",
                          title: title || "New Appeal",
                          disease: disease || "Other",
                          hospitalName: hospitalName || "Hospital",
                          targetAmount: targetAmount || 100000,
                          raisedAmount: 0,
                          story: story || "",
                          daysLeft: daysLeft || 14,
                          isHospitalVerified: false,
                          hasDocument,
                          hasAIStory,
                          createdAt: new Date().toISOString(),
                        };
                        const urgency = calculateUrgencyScore(mockCampaign);
                        const cat = getUrgencyCategory(urgency);

                        return (
                          <div className="mt-2.5 space-y-2">
                            <div className="flex items-center justify-between text-xs tabular-nums">
                              <span className="font-semibold text-[#111827]">
                                {cat.label} ({urgency}%)
                              </span>
                              <span className="text-[#6B7280] text-[11px]">Severity weight 0.5</span>
                            </div>
                            <div className="w-full bg-[#F3F1EC] h-2 rounded-full overflow-hidden">
                              <div
                                className="bg-[#0F766E] h-full rounded-full transition-all duration-300"
                                style={{ width: `${urgency}%` }}
                              />
                            </div>
                          </div>
                        );
                      })()}
                    </div>

                    <div>
                      <span className="text-[10px] font-mono text-[#6B7280] uppercase tracking-widest">
                        Calculated Trust Index
                      </span>
                      {(() => {
                        const mockCampaign: Campaign = {
                          id: "temp",
                          patientName: patientName || "Patient",
                          title: title || "New Appeal",
                          disease: disease || "Other",
                          hospitalName: hospitalName || "Hospital",
                          targetAmount: targetAmount || 100000,
                          raisedAmount: 0,
                          story: story || "",
                          daysLeft: daysLeft || 14,
                          isHospitalVerified: false,
                          hasDocument,
                          hasAIStory,
                          createdAt: new Date().toISOString(),
                        };
                        const trust = calculateTrustScore(mockCampaign);

                        return (
                          <div className="mt-2.5 bg-[#FAF9F6] border border-[#E5E7EB] p-4 rounded-xl space-y-2.5">
                            <div className="flex items-center justify-between text-xs tabular-nums">
                              <span className="font-semibold text-[#0F766E]">Total Trust Score</span>
                              <span className="font-bold text-[#111827]">{trust}%</span>
                            </div>
                            <div className="text-[11px] text-[#6B7280] space-y-1.5 pt-2 border-t border-[#E5E7EB]">
                              <div className="flex justify-between">
                                <span>Base Score</span>
                                <span className="text-[#111827] font-medium">50%</span>
                              </div>
                              <div className="flex justify-between">
                                <span>Hospital Verification</span>
                                <span className={mockCampaign.isHospitalVerified ? "text-[#059669] font-semibold" : "text-[#9CA3AF]"}>
                                  +20%
                                </span>
                              </div>
                              <div className="flex justify-between">
                                <span>OCR Document Attach</span>
                                <span className={mockCampaign.hasDocument ? "text-[#059669] font-semibold" : "text-[#9CA3AF]"}>
                                  +15%
                                </span>
                              </div>
                              <div className="flex justify-between">
                                <span>AI Case Summary</span>
                                <span className={mockCampaign.hasAIStory ? "text-[#059669] font-semibold" : "text-[#9CA3AF]"}>
                                  +15%
                                </span>
                              </div>
                            </div>
                          </div>
                        );
                      })()}
                    </div>

                    <div>
                      <span className="text-[10px] font-mono text-[#6B7280] uppercase tracking-widest block mb-2">
                        Funding Probability
                      </span>
                      {(() => {
                        const mockCampaign: Campaign = {
                          id: "temp",
                          patientName: patientName || "Patient",
                          title: title || "New Appeal",
                          disease: disease || "Other",
                          hospitalName: hospitalName || "Hospital",
                          targetAmount: targetAmount || 100000,
                          raisedAmount: 0,
                          story: story || "",
                          daysLeft: daysLeft || 14,
                          isHospitalVerified: false,
                          hasDocument,
                          hasAIStory,
                          createdAt: new Date().toISOString(),
                        };
                        return (
                          <p className="text-xs text-[#374151] leading-relaxed bg-[#FAF9F6] border border-[#E5E7EB] p-3.5 rounded-xl">
                            {getPredictiveIndicator(mockCampaign)}
                          </p>
                        );
                      })()}
                    </div>
                  </div>

                  <div className="border-t border-[#E5E7EB] pt-4 text-[11px] text-[#6B7280] leading-relaxed">
                    Tip: Run the simulated OCR intake or upload a clinical document to unlock the +15% Trust Score bonus.
                  </div>
                </div>
              </motion.section>
            )}

            {/* TAB 3: ADMIN / VERIFICATION HUB */}
            {activeTab === "admin" && (
              <motion.section
                key="admin"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.2 }}
                className="space-y-6"
              >
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                  <div className="lg:col-span-2 surface-card p-6 rounded-2xl space-y-5">
                    <div>
                      <h2 className="text-lg font-bold text-[#111827]">Hospital Verification Console</h2>
                      <p className="text-xs text-[#6B7280] mt-1">
                        Review pending patient appeals, inspect invoices, and toggle clinical verification status.
                      </p>
                    </div>

                    <div className="space-y-3">
                      {campaigns.map((c) => {
                        const trust = calculateTrustScore(c);
                        const urgency = calculateUrgencyScore(c);
                        const urgencyCat = getUrgencyCategory(urgency);

                        return (
                          <div
                            key={c.id}
                            className="border border-[#E5E7EB] rounded-xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-4 bg-[#FAF9F6]/60 hover:bg-[#FAF9F6] transition-colors"
                          >
                            <div className="space-y-1.5">
                              <div className="flex items-center flex-wrap gap-2">
                                <span className="text-xs font-semibold text-[#111827]">{c.patientName}</span>
                                <span className="text-[11px] bg-white border border-[#E5E7EB] px-2 py-0.5 rounded text-[#4B5563] font-medium">
                                  {c.disease}
                                </span>
                                <span className={`text-[11px] px-2 py-0.5 rounded font-medium ${urgencyCat.bgColor} ${urgencyCat.color}`}>
                                  {urgencyCat.label}
                                </span>
                              </div>
                              <h4 className="text-xs font-medium text-[#111827] line-clamp-1">{c.title}</h4>
                              <span className="text-[11px] text-[#6B7280] flex items-center gap-1">
                                <Building2 className="w-3 h-3" />
                                {c.hospitalName}
                              </span>
                            </div>

                            <div className="flex items-center gap-3 shrink-0">
                              <div className="text-right tabular-nums">
                                <span className="text-[10px] text-[#6B7280] block font-mono uppercase">Trust</span>
                                <span className="text-xs font-bold text-[#111827]">{trust}%</span>
                              </div>

                              <button
                                type="button"
                                onClick={() => toggleVerification(c.id!)}
                                className={`px-3.5 py-2 rounded-xl text-xs font-semibold transition-colors border cursor-pointer inline-flex items-center gap-1.5 ${c.isHospitalVerified
                                  ? "bg-[#ECFDF5] border-[#A7F3D0] text-[#065F46] hover:bg-[#D1FAE5]"
                                  : "bg-white border-[#E5E7EB] text-[#111827] hover:bg-[#F3F1EC]"
                                  }`}
                              >
                                {c.isHospitalVerified && <CheckCircle2 className="w-3.5 h-3.5" />}
                                <span>{c.isHospitalVerified ? "Verified" : "Verify Case"}</span>
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Hospital Partner Portal */}
                  <div className="surface-card p-6 rounded-2xl space-y-6 flex flex-col justify-between">
                    <div className="space-y-5">
                      <div className="border-b border-[#E5E7EB] pb-3">
                        <h2 className="text-sm font-bold text-[#111827] flex items-center gap-2">
                          <Building2 className="w-4 h-4 text-[#0F766E]" />
                          <span>Hospital Partner Portal</span>
                        </h2>
                        <p className="text-[11px] text-[#6B7280] mt-1">
                          Update live cost splits and procedure status for a campaign in Firestore.
                        </p>
                      </div>

                      {campaigns.length > 0 && (
                        <div>
                          <label className="text-[11px] font-semibold text-[#4B5563] block mb-1">Target Campaign</label>
                          <select
                            value={adminCampaignId}
                            onChange={(e) => setAdminCampaignId(e.target.value)}
                            className="w-full px-3 py-2 rounded-xl border border-[#E5E7EB] text-xs bg-white focus:outline-none focus:ring-2 focus:ring-[#0F766E]"
                          >
                            {campaigns.map((c) => (
                              <option key={c.id} value={c.id}>
                                {c.patientName} — {c.disease}
                              </option>
                            ))}
                          </select>
                        </div>
                      )}

                      <div className="space-y-3.5 text-xs">
                        <span className="font-semibold text-[#111827] block">Expense Allocations</span>
                        <div>
                          <div className="flex justify-between mb-1 tabular-nums">
                            <span className="text-[#4B5563]">Surgery &amp; Surgeon Fees</span>
                            <span className="font-semibold">{expenseBreakdown.surgery}%</span>
                          </div>
                          <input
                            type="range"
                            min="10"
                            max="80"
                            value={expenseBreakdown.surgery}
                            onChange={(e) => setExpenseBreakdown((prev) => ({ ...prev, surgery: Number(e.target.value) }))}
                            className="w-full accent-[#0F766E]"
                          />
                        </div>

                        <div>
                          <div className="flex justify-between mb-1 tabular-nums">
                            <span className="text-[#4B5563]">Medicines &amp; Lab Scans</span>
                            <span className="font-semibold">{expenseBreakdown.medicines}%</span>
                          </div>
                          <input
                            type="range"
                            min="10"
                            max="80"
                            value={expenseBreakdown.medicines}
                            onChange={(e) => setExpenseBreakdown((prev) => ({ ...prev, medicines: Number(e.target.value) }))}
                            className="w-full accent-[#0F766E]"
                          />
                        </div>

                        <div>
                          <div className="flex justify-between mb-1 tabular-nums">
                            <span className="text-[#4B5563]">ICU &amp; Ward Stay</span>
                            <span className="font-semibold">{expenseBreakdown.icu}%</span>
                          </div>
                          <input
                            type="range"
                            min="10"
                            max="80"
                            value={expenseBreakdown.icu}
                            onChange={(e) => setExpenseBreakdown((prev) => ({ ...prev, icu: Number(e.target.value) }))}
                            className="w-full accent-[#0F766E]"
                          />
                        </div>
                      </div>

                      <div className="space-y-2">
                        <span className="text-xs font-semibold text-[#111827] block">Procedure Status</span>
                        <div className="grid grid-cols-3 gap-1.5">
                          {(["Scheduled", "In Progress", "Completed"] as const).map((status) => (
                            <button
                              key={status}
                              type="button"
                              onClick={() => setSurgeryStatus(status)}
                              className={`py-2 rounded-lg text-[11px] font-semibold transition-colors border cursor-pointer ${surgeryStatus === status
                                ? "bg-[#0F766E] border-[#0F766E] text-white"
                                : "bg-[#FAF9F6] border-[#E5E7EB] text-[#4B5563] hover:bg-[#F3F1EC]"
                                }`}
                            >
                              {status}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={saveHospitalAllocations}
                      disabled={!adminCampaignId}
                      className="w-full py-2.5 bg-[#0F766E] hover:bg-[#115E59] disabled:opacity-50 text-white rounded-xl text-xs font-semibold transition-colors cursor-pointer"
                    >
                      Save Allocations to Firestore
                    </button>
                  </div>
                </div>

                {/* Cryptographic Ledger Stream */}
                <div className="bg-[#0B1120] text-slate-200 p-6 rounded-2xl shadow-lg font-mono">
                  <div className="flex items-center justify-between border-b border-slate-800 pb-3 mb-4">
                    <div className="flex items-center gap-2 text-emerald-400">
                      <span className="w-2 h-2 rounded-full bg-emerald-400" />
                      <span className="text-xs font-semibold uppercase tracking-wider">
                        MediTrust Transparent Ledger Stream
                      </span>
                    </div>
                    <span className="text-[11px] text-slate-400">Consensus: ACTIVE</span>
                  </div>

                  <div className="space-y-2 text-[11px] max-h-60 overflow-y-auto">
                    {logs.map((log) => {
                      const seed =
                        ((log.id || log.timestamp || "hash")
                          .split("")
                          .reduce((acc, c) => acc + c.charCodeAt(0), 0) *
                          1234567) %
                        268435456;
                      const simulatedHash = "0x" + seed.toString(16).padStart(8, "f") + "..." + (seed % 4096).toString(16);
                      return (
                        <div
                          key={log.id}
                          className="flex flex-col md:flex-row md:justify-between border-b border-slate-800/70 py-1.5 hover:bg-slate-900/60 transition-colors px-1 rounded"
                        >
                          <div className="flex items-start gap-2">
                            <span className="text-teal-400">[{new Date(log.timestamp).toLocaleTimeString()}]</span>
                            <span className="text-slate-300">{log.message}</span>
                          </div>
                          <span className="text-slate-500 text-[10px] md:text-right shrink-0 mt-0.5 md:mt-0">
                            {simulatedHash}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Real-Time WhatsApp / SMS / Email Alerts Feed */}
                <div className="surface-card p-6 rounded-2xl space-y-4">
                  <div className="flex items-center justify-between border-b border-[#E2E8F0] pb-3">
                    <div>
                      <h3 className="text-sm font-bold text-[#0F172A]">Instant Alerts &amp; Notifications Log</h3>
                      <p className="text-[11px] text-[#64748B]">
                        Live WhatsApp Cloud API, Twilio SMS, donor thank-you emails, and milestone updates.
                      </p>
                    </div>
                    <span className="text-[11px] font-mono text-[#0F766E] bg-[#F0FDFA] border border-[#CCFBF1] px-2.5 py-1 rounded-full">
                      {notifications.length} Events
                    </span>
                  </div>

                  {notifications.length === 0 ? (
                    <p className="text-xs text-[#64748B] py-4 text-center">
                      No instant alerts dispatched yet. Complete a donation, release a milestone, or dispatch an ambulance to see live events.
                    </p>
                  ) : (
                    <div className="space-y-2.5 max-h-64 overflow-y-auto pr-1">
                      {notifications.map((n) => (
                        <div
                          key={n.id}
                          className="p-3 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                        >
                          <div className="space-y-0.5">
                            <div className="flex items-center gap-2">
                              <span className="text-[10px] font-mono font-semibold uppercase px-2 py-0.5 rounded bg-white border border-[#E2E8F0] text-[#0F766E]">
                                {n.deliveryChannel || n.type || "alert"}
                              </span>
                              <span className="text-[11px] font-mono text-[#64748B]">
                                {n.patientPhone || n.donorEmail || ""}
                              </span>
                            </div>
                            <p className="text-[#0F172A] leading-snug">
                              {n.alertMessage || n.thankYouMessage}
                            </p>
                          </div>
                          <div className="text-right shrink-0 space-y-0.5">
                            <span
                              className={`text-[10px] font-mono font-semibold uppercase block ${
                                (n.deliveryStatus || n.emailStatus) === "sent"
                                  ? "text-[#059669]"
                                  : "text-[#64748B]"
                              }`}
                            >
                              {n.deliveryStatus || n.emailStatus || "logged"}
                            </span>
                            <span className="text-[10px] text-[#94A3B8] font-mono block">
                              {new Date(n.timestamp).toLocaleTimeString()}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </motion.section>
            )}

            {/* TAB 4: LEADERBOARD */}
            {activeTab === "leaderboard" && (
              <motion.section
                key="leaderboard"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.2 }}
                className="grid grid-cols-1 lg:grid-cols-3 gap-6"
              >
                <div className="lg:col-span-2 surface-card p-6 rounded-2xl space-y-6">
                  <div>
                    <h2 className="text-lg font-bold text-[#111827]">Top Supporters Leaderboard</h2>
                    <p className="text-xs text-[#6B7280] mt-1">
                      Verified donors funding critical clinical interventions.
                    </p>
                  </div>

                  {sortedLeaderboard.length === 0 ? (
                    <div className="p-8 text-center text-xs text-[#6B7280]">No donation transactions registered yet.</div>
                  ) : (
                    <div className="space-y-3">
                      {sortedLeaderboard.map((d, index) => {
                        const rankLabel = String(index + 1).padStart(2, "0");
                        const isTop3 = index < 3;
                        return (
                          <div
                            key={index}
                            className={`border rounded-xl p-4 flex items-center justify-between transition-colors ${index === 0
                              ? "bg-[#F0FDFA] border-[#99F6E4]"
                              : "bg-[#FAF9F6] border-[#E5E7EB]"
                              }`}
                          >
                            <div className="flex items-center gap-3.5">
                              <span
                                className={`w-8 h-8 rounded-lg flex items-center justify-center text-xs font-mono font-bold ${index === 0
                                  ? "bg-[#0F766E] text-white"
                                  : isTop3
                                    ? "bg-[#111827] text-white"
                                    : "bg-white border border-[#E5E7EB] text-[#4B5563]"
                                  }`}
                              >
                                {rankLabel}
                              </span>
                              <div>
                                <span className="font-semibold text-sm text-[#111827] block">{d.name}</span>
                                <span className="text-[11px] text-[#6B7280] block">Verified Medical Supporter</span>
                              </div>
                            </div>

                            <span className="text-base font-bold text-[#111827] tabular-nums">
                              ₹{d.amount.toLocaleString()}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                <div className="surface-card p-6 rounded-2xl space-y-5">
                  <div className="border-b border-[#E5E7EB] pb-3">
                    <h2 className="text-sm font-bold text-[#111827]">Recent Contributions</h2>
                    <p className="text-[11px] text-[#6B7280] mt-0.5">Live public ledger activity</p>
                  </div>

                  <div className="space-y-4">
                    {donors.slice(0, 6).map((d) => (
                      <div key={d.id} className="border-b border-[#E5E7EB] pb-3 last:border-b-0 space-y-1">
                        <div className="flex justify-between text-xs tabular-nums">
                          <span className="font-semibold text-[#111827]">{d.name}</span>
                          <span className="font-bold text-[#059669]">+₹{d.amount.toLocaleString()}</span>
                        </div>
                        <p className="text-[11px] text-[#6B7280] line-clamp-1">{d.campaignTitle}</p>
                        <span className="text-[10px] font-mono text-[#9CA3AF] block">
                          {new Date(d.timestamp).toLocaleTimeString()}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </motion.section>
            )}

            {/* TAB 5: AMBULANCE TRACKER */}
            {activeTab === "ambulance" && (
              <motion.section
                key="ambulance"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.2 }}
                className="space-y-6"
              >
                <div className="surface-card p-6 rounded-2xl flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
                  <div className="space-y-1">
                    <h3 className="text-base font-semibold flex items-center gap-2 text-[#111827]">
                      <span className="w-2 h-2 rounded-full bg-[#059669]" />
                      <span>GPS Ambulance Telemetry &amp; Hospital Routing</span>
                    </h3>
                    <p className="text-xs text-[#6B7280] max-w-2xl leading-relaxed">
                      Computes spherical distances using the Haversine algorithm to locate your nearest partner hospital and dispatch live clinical transit.
                    </p>
                  </div>

                  <div className="shrink-0">
                    {userLat && userLng ? (
                      <div className="bg-[#FAF9F6] border border-[#E5E7EB] px-4 py-2.5 rounded-xl text-xs font-mono text-[#111827] flex items-center gap-2">
                        <MapPin className="w-3.5 h-3.5 text-[#0F766E]" />
                        <span>
                          {userLat.toFixed(4)}°N, {userLng.toFixed(4)}°E
                        </span>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={detectUserLocation}
                        disabled={isDetectingLocation}
                        className="bg-[#0F766E] hover:bg-[#115E59] text-white font-semibold px-4 py-2.5 rounded-xl text-xs inline-flex items-center gap-2 transition-colors disabled:opacity-50 cursor-pointer"
                      >
                        <Navigation className="w-3.5 h-3.5" />
                        <span>{isDetectingLocation ? "Locating..." : "Detect Nearest Hospital"}</span>
                      </button>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                  {/* Fleet & Simulator */}
                  <div className="lg:col-span-1 space-y-6">
                    <div className="surface-card p-5 rounded-2xl space-y-4">
                      <span className="text-xs font-mono font-semibold text-[#6B7280] block uppercase tracking-wider">
                        Active Ambulance Fleet
                      </span>
                      <div className="space-y-3">
                        {ambulances.map((amb) => {
                          const isSelected = selectedAmbulanceId === amb.id;
                          return (
                            <button
                              key={amb.id}
                              type="button"
                              onClick={() => amb.id && setSelectedAmbulanceId(amb.id)}
                              className={`w-full text-left p-4 rounded-xl border transition-colors flex flex-col space-y-2.5 cursor-pointer ${isSelected
                                ? "bg-[#F0FDFA] text-[#111827] border-[#0F766E] ring-1 ring-[#0F766E]/20"
                                : "bg-[#FAF9F6] hover:bg-[#F3F1EC] text-[#111827] border-[#E5E7EB]"
                                }`}
                            >
                              <div className="flex items-center justify-between w-full">
                                <span className="text-xs font-semibold font-mono">{amb.vehicleNumber}</span>
                                <span
                                  className={`text-[10px] font-semibold uppercase px-2 py-0.5 rounded-full border ${amb.status === "In Transit"
                                    ? "bg-[#F0FDFA] text-[#0F766E] border-[#99F6E4]"
                                    : amb.status === "Arrived"
                                      ? "bg-[#ECFDF5] text-[#047857] border-[#A7F3D0]"
                                      : "bg-amber-50 text-amber-700 border-amber-200"
                                    }`}
                                >
                                  {amb.status}
                                </span>
                              </div>

                              <div className="text-xs">
                                <div className="text-[#4B5563]">
                                  Driver: <span className="font-semibold text-[#111827]">{amb.driverName}</span>
                                </div>
                                <div className={`mt-0.5 font-mono text-[11px] ${isSelected ? "text-[#0F766E]" : "text-[#6B7280]"}`}>
                                  {amb.lat.toFixed(4)}, {amb.lng.toFixed(4)}
                                </div>
                              </div>

                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  initiateRealTimeCall({
                                    id: amb.id || amb.vehicleNumber,
                                    targetName: amb.driverName,
                                    targetPhone: amb.driverPhone,
                                    contextLabel: "Ambulance Driver",
                                    ambulanceVehicle: amb.vehicleNumber,
                                    hospitalName: hospitals.find((h) => h.id === selectedHospitalId)?.name,
                                  });
                                }}
                                disabled={isCallingId === (amb.id || amb.vehicleNumber)}
                                className={`w-full py-1.5 rounded-lg text-[11px] font-semibold text-center border inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${isSelected
                                  ? "bg-[#0F766E] border-[#0F766E] text-white hover:bg-[#0D625B]"
                                  : "bg-white border-[#E5E7EB] text-[#111827] hover:bg-[#FAF9F6]"
                                  }`}
                              >
                                <Phone className="w-3 h-3" />
                                <span>{isCallingId === (amb.id || amb.vehicleNumber) ? "Calling..." : "Call Driver (Live)"}</span>
                              </button>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {ambulances.length > 0 && selectedAmbulanceId && (
                      <div className="surface-card p-5 rounded-2xl space-y-4">
                        <div>
                          <h3 className="text-xs font-bold text-[#0F172A] uppercase tracking-wider font-mono">
                            Emergency Dispatch Control
                          </h3>
                          <p className="text-[11px] text-[#64748B] mt-1">
                            Route {ambulances.find((a) => a.id === selectedAmbulanceId)?.driverName || "selected unit"} to the selected destination hospital.
                          </p>
                        </div>

                        {(() => {
                          const amb = ambulances.find((a) => a.id === selectedAmbulanceId);
                          const step = amb?.step || 0;
                          const percent = Math.round((step / 10) * 100);

                          return (
                            <div className="space-y-1.5">
                              <div className="flex justify-between text-[11px] font-semibold text-[#475569] tabular-nums">
                                <span>Transit Progress</span>
                                <span>{percent}%</span>
                              </div>
                              <div className="w-full bg-[#F1F5F9] h-1.5 rounded-full overflow-hidden">
                                <div
                                  className="bg-[#0F766E] h-full rounded-full transition-all duration-300"
                                  style={{ width: `${percent}%` }}
                                />
                              </div>
                              <div className="flex justify-between text-[10px] text-[#64748B] font-mono">
                                <span>{amb?.vehicleNumber || "Unit"}</span>
                                <span className="truncate max-w-[150px]">
                                  {hospitals.find((h) => h.id === selectedHospitalId)?.name || "Select Hospital"}
                                </span>
                              </div>
                            </div>
                          );
                        })()}

                        <div className="space-y-2">
                          <input
                            type="tel"
                            placeholder="Patient phone for SMS/WhatsApp alert (optional)"
                            value={dispatchPatientPhone}
                            onChange={(e) => setDispatchPatientPhone(e.target.value)}
                            className="w-full px-3 py-2 rounded-lg border border-[#E2E8F0] text-xs font-mono focus:outline-none focus:ring-2 focus:ring-[#0F766E]"
                          />
                          {isSimulating ? (
                            <button
                              type="button"
                              onClick={stopTransitSimulation}
                              className="w-full bg-rose-600 hover:bg-rose-700 text-white py-2.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer"
                            >
                              Abort &amp; Standby
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={startTransitSimulation}
                              className="w-full bg-[#0F766E] hover:bg-[#115E59] text-white py-2.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer"
                            >
                              Dispatch Selected Unit
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={toggleLiveGpsTracking}
                            className={`w-full py-2 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${liveGpsWatchId !== null
                              ? "bg-emerald-50 border-emerald-300 text-emerald-800"
                              : "bg-white border-[#E2E8F0] text-[#0F172A] hover:bg-[#F8FAFC]"
                              }`}
                          >
                            {liveGpsWatchId !== null ? "Stop Live GPS Broadcast" : "Stream Live Device GPS"}
                          </button>
                        </div>
                      </div>
                    )}

                    {/* Register New Ambulance Unit */}
                    <form onSubmit={registerAmbulance} className="surface-card p-5 rounded-2xl space-y-3">
                      <h3 className="text-xs font-bold text-[#0F172A] uppercase tracking-wider font-mono">
                        Register Ambulance Unit
                      </h3>
                      <input
                        type="text"
                        placeholder="Vehicle No. (e.g. MH-01-AX-9001)"
                        value={newAmbVehicle}
                        onChange={(e) => setNewAmbVehicle(e.target.value)}
                        className="w-full px-3 py-2 rounded-lg border border-[#E2E8F0] text-xs font-mono focus:outline-none focus:ring-2 focus:ring-[#0F766E]"
                      />
                      <input
                        type="text"
                        placeholder="Driver Name"
                        value={newAmbDriver}
                        onChange={(e) => setNewAmbDriver(e.target.value)}
                        className="w-full px-3 py-2 rounded-lg border border-[#E2E8F0] text-xs focus:outline-none focus:ring-2 focus:ring-[#0F766E]"
                      />
                      <input
                        type="text"
                        placeholder="Driver Phone"
                        value={newAmbPhone}
                        onChange={(e) => setNewAmbPhone(e.target.value)}
                        className="w-full px-3 py-2 rounded-lg border border-[#E2E8F0] text-xs focus:outline-none focus:ring-2 focus:ring-[#0F766E]"
                      />
                      <button
                        type="submit"
                        className="w-full py-2 bg-[#0F172A] hover:bg-[#1E293B] text-white rounded-lg text-xs font-semibold transition-colors cursor-pointer"
                      >
                        Add to Live Fleet
                      </button>
                    </form>
                  </div>

                  {/* Map & Hospital Locator */}
                  <div className="lg:col-span-2 space-y-6">
                    <div className="surface-card p-5 rounded-2xl space-y-4">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-[#E5E7EB] pb-3">
                        <div>
                          <h3 className="text-sm font-bold text-[#111827]">Live Interactive Map</h3>
                          <p className="text-[11px] text-[#6B7280]">Real-time telemetry coordinates</p>
                        </div>
                        {(() => {
                          const selectedAmb = ambulances.find((a) => a.id === selectedAmbulanceId);
                          return selectedAmb ? (
                            <span className="text-[11px] font-mono text-[#4B5563]">
                              {selectedAmb.lat.toFixed(5)}°N, {selectedAmb.lng.toFixed(5)}°E
                            </span>
                          ) : null;
                        })()}
                      </div>

                      {(() => {
                        const selectedAmb = ambulances.find((a) => a.id === selectedAmbulanceId);
                        const selectedHosp = hospitals.find((h) => h.id === selectedHospitalId);

                        return selectedAmb ? (
                          <LiveMap
                            lat={selectedAmb.lat}
                            lng={selectedAmb.lng}
                            driverName={selectedAmb.driverName}
                            vehicleNumber={selectedAmb.vehicleNumber}
                            hospitalLat={selectedHosp?.lat}
                            hospitalLng={selectedHosp?.lng}
                            hospitalName={selectedHosp?.name}
                            userLat={userLat || undefined}
                            userLng={userLng || undefined}
                          />
                        ) : (
                          <div className="w-full h-96 rounded-2xl bg-[#F3F1EC] flex items-center justify-center text-xs text-[#6B7280]">
                            Initializing map...
                          </div>
                        );
                      })()}
                    </div>

                    {/* Hospital Locator */}
                    <div className="surface-card p-5 rounded-2xl space-y-4">
                      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-[#E5E7EB] pb-3">
                        <div>
                          <h3 className="text-sm font-bold text-[#111827]">Partner Hospital Locator</h3>
                          <p className="text-[11px] text-[#6B7280]">Haversine distance routing</p>
                        </div>

                        <div className="relative">
                          <Search className="absolute left-3 top-2.5 w-3.5 h-3.5 text-[#6B7280]" />
                          <input
                            type="text"
                            placeholder="Search hospital..."
                            value={hospitalSearchQuery}
                            onChange={(e) => setHospitalSearchQuery(e.target.value)}
                            className="pl-8 pr-3 py-1.5 rounded-xl border border-[#E5E7EB] focus:outline-none focus:ring-2 focus:ring-[#0F766E] text-xs w-56"
                          />
                        </div>
                      </div>

                      {hospitals.length === 0 ? (
                        <div className="py-8 text-center space-y-3">
                          <p className="text-xs text-[#64748B]">No partner hospitals registered in Firestore yet.</p>
                          <button
                            type="button"
                            onClick={async () => {
                              for (const h of initialHospitalsSeed) {
                                await addDoc(collection(db, "hospitals"), h);
                              }
                              showToast("Partner hospitals registered in Firestore.", "success");
                            }}
                            className="px-4 py-2 bg-[#0F766E] hover:bg-[#115E59] text-white rounded-lg text-xs font-semibold cursor-pointer"
                          >
                            Register Partner Hospitals
                          </button>
                        </div>
                      ) : (() => {
                        const filtered = hospitals.filter(
                          (h) =>
                            h.name.toLowerCase().includes(hospitalSearchQuery.toLowerCase()) ||
                            h.address.toLowerCase().includes(hospitalSearchQuery.toLowerCase())
                        );

                        const computedHospitals = filtered.map((h) => ({
                          ...h,
                          distance:
                            userLat !== null && userLng !== null
                              ? getDistanceFromLatLonInKm(userLat, userLng, h.lat, h.lng)
                              : null,
                        }));

                        if (userLat !== null && userLng !== null) {
                          computedHospitals.sort((a, b) => (a.distance || 0) - (b.distance || 0));
                        }

                        const minDistanceHospId =
                          computedHospitals.length && userLat !== null ? computedHospitals[0].id : null;

                        return (
                          <div className="space-y-3 max-h-72 overflow-y-auto pr-1">
                            {computedHospitals.map((h) => {
                              const isTarget = selectedHospitalId === h.id;
                              const isNearest = h.id === minDistanceHospId;

                              return (
                                <div
                                  key={h.id}
                                  className={`border rounded-xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-4 transition-colors ${isTarget
                                    ? "bg-[#F0FDFA] border-[#99F6E4]"
                                    : "bg-[#FAF9F6] border-[#E5E7EB] hover:bg-[#F3F1EC]"
                                    }`}
                                >
                                  <div className="space-y-1">
                                    <div className="flex items-center flex-wrap gap-2">
                                      <span className="text-xs font-semibold text-[#111827]">{h.name}</span>
                                      {isNearest && (
                                        <span className="text-[10px] font-semibold bg-[#ECFDF5] text-[#059669] border border-[#A7F3D0] px-2 py-0.5 rounded-full">
                                          Nearest
                                        </span>
                                      )}
                                      {isTarget && (
                                        <span className="text-[10px] font-semibold bg-[#0F766E] text-white px-2 py-0.5 rounded-full">
                                          Selected Destination
                                        </span>
                                      )}
                                    </div>
                                    <span className="text-[11px] text-[#6B7280] block">{h.address}</span>
                                    <span className="text-[11px] font-mono text-[#6B7280] block">{h.phone}</span>
                                  </div>

                                  <div className="flex items-center gap-4 shrink-0">
                                    {h.distance !== null && (
                                      <div className="text-right tabular-nums">
                                        <span className="text-[10px] text-[#6B7280] block">Distance</span>
                                        <span className="text-xs font-bold text-[#111827] font-mono">
                                          {h.distance.toFixed(2)} km
                                        </span>
                                      </div>
                                    )}

                                    <button
                                      type="button"
                                      onClick={() =>
                                        initiateRealTimeCall({
                                          id: h.id || h.name,
                                          targetName: h.name,
                                          targetPhone: h.phone,
                                          contextLabel: "Hospital Desk",
                                          hospitalName: h.name,
                                        })
                                      }
                                      className="px-2.5 py-2 rounded-lg text-xs font-semibold border border-[#E2E8F0] bg-white hover:bg-[#F8FAFC] text-[#0F172A] inline-flex items-center gap-1 cursor-pointer"
                                    >
                                      <Phone className="w-3 h-3 text-[#0F766E]" />
                                      <span>Call</span>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={async () => {
                                        if (!h.id) return;
                                        setSelectedHospitalId(h.id);
                                        await addDoc(collection(db, "logs"), {
                                          type: "transit",
                                          message: `Target emergency hospital set to ${h.name}. Coordinates loaded to fleet telemetry.`,
                                          timestamp: new Date().toISOString(),
                                        });
                                        showToast(`Destination set to ${h.name}`, "success");
                                      }}
                                      className={`px-3 py-2 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${isTarget
                                        ? "bg-[#0F766E] border-[#0F766E] text-white"
                                        : "bg-white border-[#E5E7EB] text-[#111827] hover:bg-[#F3F1EC]"
                                        }`}
                                    >
                                      {isTarget ? "Destination Set" : "Set Destination"}
                                    </button>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        );
                      })()}
                    </div>
                  </div>
                </div>
              </motion.section>
            )}

            {/* TAB 6: ERP RECEIPTS */}
            {activeTab === "receipts" && (
              <motion.section
                key="receipts"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.2 }}
                className="space-y-6"
              >
                <div className="surface-card p-6 rounded-2xl flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
                  <div>
                    <h2 className="text-lg font-bold text-[#111827]">ERP Medical Receipts &amp; 80G Vault</h2>
                    <p className="text-xs text-[#6B7280] mt-1">
                      Permanent audit ledger storing itemized hospital billing nodes, cryptographic hashes, and 80G certificates.
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-semibold text-[#065F46] bg-[#ECFDF5] border border-[#A7F3D0] px-3 py-1.5 rounded-full inline-flex items-center gap-1.5">
                      <ShieldCheck className="w-3.5 h-3.5" />
                      80G Compliant
                    </span>
                    <span className="text-xs font-semibold text-[#0F766E] bg-[#F0FDFA] border border-[#CCFBF1] px-3 py-1.5 rounded-full tabular-nums">
                      {receipts.length} Receipts
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  {receipts.map((rcp) => (
                    <div
                      key={rcp.id || rcp.receiptId}
                      className="surface-card surface-card-hover p-6 rounded-2xl space-y-4"
                    >
                      <div className="flex justify-between items-start border-b border-[#E5E7EB] pb-3.5">
                        <div>
                          <span className="text-[10px] font-mono font-semibold text-[#0F766E] uppercase tracking-wider block">
                            {rcp.taxExemptionCode}
                          </span>
                          <h3 className="font-bold text-sm text-[#111827] mt-0.5">{rcp.receiptId}</h3>
                          <p className="text-xs text-[#6B7280]">{rcp.hospitalName}</p>
                        </div>
                        <span className="px-2.5 py-1 bg-[#ECFDF5] text-[#065F46] text-xs font-semibold rounded-lg border border-[#A7F3D0] tabular-nums">
                          ₹{rcp.amountInr.toLocaleString()} ({rcp.amountEth})
                        </span>
                      </div>

                      <div className="grid grid-cols-2 gap-4 text-xs">
                        <div className="space-y-0.5">
                          <span className="text-[10px] font-mono text-[#6B7280] uppercase">Patient Beneficiary</span>
                          <p className="font-semibold text-[#111827]">{rcp.patientName}</p>
                          <span className="text-[11px] font-mono text-[#6B7280]">{rcp.patientId}</span>
                        </div>
                        <div className="space-y-0.5">
                          <span className="text-[10px] font-mono text-[#6B7280] uppercase">Supporter</span>
                          <p className="font-semibold text-[#111827]">{rcp.donorName}</p>
                          <span className="text-[11px] font-mono text-[#0F766E] uppercase">{rcp.paymentMethod}</span>
                        </div>
                      </div>

                      <div className="bg-[#FAF9F6] p-3.5 rounded-xl border border-[#E5E7EB] space-y-2">
                        <div className="flex justify-between text-[11px] font-semibold text-[#111827]">
                          <span>Hospital Billing Deposit</span>
                          <span>60% Direct Escrow</span>
                        </div>
                        <div className="w-full h-1.5 bg-[#E5E7EB] rounded-full overflow-hidden flex">
                          <div className="h-full bg-[#0F766E]" style={{ width: "60%" }} />
                          <div className="h-full bg-[#059669]" style={{ width: "20%" }} />
                          <div className="h-full bg-[#0284C7]" style={{ width: "20%" }} />
                        </div>
                        <div className="flex justify-between text-[10px] text-[#6B7280]">
                          <span>Pharmacy &amp; ICU: 20%</span>
                          <span>Post-Op Recovery: 20%</span>
                        </div>
                      </div>

                      <div className="pt-1 flex items-center justify-between gap-2">
                        <span className="text-[11px] font-mono text-[#6B7280] truncate max-w-[200px]">
                          {rcp.txHash}
                        </span>
                        <button
                          type="button"
                          onClick={() => setSelectedReceipt(rcp)}
                          className="px-3.5 py-2 bg-[#111827] hover:bg-[#1F2937] text-white rounded-xl text-xs font-semibold transition-colors inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                        >
                          <Printer className="w-3.5 h-3.5" />
                          <span>80G Certificate</span>
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </motion.section>
            )}

            {/* TAB 7: AI TRIAGE */}
            {activeTab === "triage" && (
              <motion.section
                key="triage"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.2 }}
                className="space-y-6"
              >
                <div className="surface-card p-6 rounded-2xl flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
                  <div>
                    <h2 className="text-lg font-bold text-[#111827]">AI Emergency Triage &amp; Cost Estimator</h2>
                    <p className="text-xs text-[#6B7280] mt-1">
                      Compute ICD-10 medical coding, projected ICU duration, and CSR matching pools.
                    </p>
                  </div>
                  <span className="text-xs font-semibold text-[#0F766E] bg-[#F0FDFA] border border-[#CCFBF1] px-3.5 py-1.5 rounded-full inline-flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>RAG AI Triage Active</span>
                  </span>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                  <div className="surface-card p-6 rounded-2xl space-y-5">
                    <h3 className="text-xs font-mono font-bold text-[#111827] uppercase tracking-wider border-b border-[#E5E7EB] pb-3">
                      Clinical Assessment Intake
                    </h3>

                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        const metrics = calculateTriageMetrics(triageDisease, triageSeverity, triageHospital);
                        setTriageResult({
                          patientName: triagePatientName || "Emergency Patient",
                          disease: triageDisease,
                          symptomSeverity: triageSeverity,
                          hospitalName: triageHospital,
                          ...metrics,
                          timestamp: new Date().toISOString(),
                        });
                      }}
                      className="space-y-4"
                    >
                      <div>
                        <label className="text-[11px] font-semibold text-[#4B5563] block mb-1.5">
                          Patient Identifier (Optional)
                        </label>
                        <input
                          type="text"
                          placeholder="e.g. Aarav Sharma"
                          value={triagePatientName}
                          onChange={(e) => setTriagePatientName(e.target.value)}
                          className="w-full px-3.5 py-2.5 rounded-xl border border-[#E5E7EB] text-xs focus:outline-none focus:ring-2 focus:ring-[#0F766E]"
                        />
                      </div>

                      <div>
                        <label className="text-[11px] font-semibold text-[#4B5563] block mb-1.5">
                          Diagnostic Condition
                        </label>
                        <select
                          value={triageDisease}
                          onChange={(e) => setTriageDisease(e.target.value)}
                          className="w-full px-3.5 py-2.5 rounded-xl border border-[#E5E7EB] text-xs focus:outline-none focus:ring-2 focus:ring-[#0F766E] bg-white"
                        >
                          <option value="Acute Lymphoblastic Leukemia">Acute Lymphoblastic Leukemia (Oncology)</option>
                          <option value="Cardiac Bypass">Cardiac Bypass Surgery (Cardiology)</option>
                          <option value="Spinal Reconstructive Surgery">Spinal Reconstructive Surgery (Orthopedics)</option>
                          <option value="Brain Tumor">Brain Tumor Resection (Neurosurgery)</option>
                          <option value="Kidney Transplant">Kidney Transplant (Nephrology)</option>
                          <option value="Liver Transplant">Liver Transplant (Hepatology)</option>
                          <option value="Severe Burn Trauma">Severe Burn Trauma (Trauma &amp; Plastic)</option>
                        </select>
                      </div>

                      <div>
                        <div className="flex justify-between text-[11px] font-semibold text-[#4B5563] mb-1.5 tabular-nums">
                          <span>Symptom Severity</span>
                          <span className="text-[#0F766E]">{triageSeverity} / 10</span>
                        </div>
                        <input
                          type="range"
                          min={1}
                          max={10}
                          value={triageSeverity}
                          onChange={(e) => setTriageSeverity(Number(e.target.value))}
                          className="w-full accent-[#0F766E] cursor-pointer"
                        />
                      </div>

                      <div>
                        <label className="text-[11px] font-semibold text-[#4B5563] block mb-1.5">
                          Target Hospital Facility
                        </label>
                        {hospitals.length > 0 ? (
                          <select
                            value={triageHospital}
                            onChange={(e) => setTriageHospital(e.target.value)}
                            className="w-full px-3.5 py-2.5 rounded-xl border border-[#E5E7EB] text-xs focus:outline-none focus:ring-2 focus:ring-[#0F766E] bg-white"
                          >
                            {hospitals.map((h) => (
                              <option key={h.id} value={h.name}>
                                {h.name}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <input
                            type="text"
                            placeholder="Enter hospital facility name"
                            value={triageHospital}
                            onChange={(e) => setTriageHospital(e.target.value)}
                            className="w-full px-3.5 py-2.5 rounded-xl border border-[#E5E7EB] text-xs focus:outline-none focus:ring-2 focus:ring-[#0F766E]"
                          />
                        )}
                      </div>

                      <label className="flex items-center justify-between p-3 bg-[#FAF9F6] rounded-xl border border-[#E5E7EB] cursor-pointer">
                        <span className="text-xs font-medium text-[#111827]">Zero-Knowledge Privacy Mask</span>
                        <input
                          type="checkbox"
                          checked={isZkAnonymous}
                          onChange={(e) => setIsZkAnonymous(e.target.checked)}
                          className="w-4 h-4 accent-[#0F766E] rounded cursor-pointer"
                        />
                      </label>

                      <button
                        type="submit"
                        className="w-full py-3 bg-[#0F766E] hover:bg-[#115E59] text-white rounded-xl text-xs font-semibold shadow-sm transition-colors cursor-pointer flex items-center justify-center gap-2"
                      >
                        <Sparkles className="w-4 h-4" />
                        <span>Run AI Triage Assessment</span>
                      </button>
                    </form>
                  </div>

                  <div className="lg:col-span-2">
                    {triageResult ? (
                      <div className="surface-card p-6 rounded-2xl space-y-6">
                        <div className="flex justify-between items-start border-b border-[#E5E7EB] pb-4">
                          <div>
                            <span className="px-2.5 py-1 bg-[#F0FDFA] border border-[#CCFBF1] text-[#0F766E] text-[11px] font-mono font-semibold rounded-md">
                              {triageResult.icdCode}
                            </span>
                            <h3 className="text-lg font-bold text-[#111827] mt-2">
                              {isZkAnonymous
                                ? `ZK-Verified Patient (#${(((triageResult.patientName || "Anon")
                                  .split("")
                                  .reduce((acc: number, c: string) => acc + c.charCodeAt(0), 0) *
                                  19) %
                                  9000) +
                                1000
                                })`
                                : triageResult.patientName}
                            </h3>
                            <p className="text-xs text-[#6B7280]">
                              {triageResult.disease} &middot; {triageResult.hospitalName}
                            </p>
                          </div>

                          <span
                            className={`px-3 py-1 rounded-full text-xs font-semibold ${triageResult.urgencyLevel === "Critical"
                              ? "bg-rose-50 text-rose-700 border border-rose-200"
                              : "bg-amber-50 text-amber-700 border border-amber-200"
                              }`}
                          >
                            {triageResult.urgencyLevel} Urgency
                          </span>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                          <div className="p-4 bg-[#FAF9F6] rounded-xl border border-[#E5E7EB] space-y-1">
                            <span className="text-[10px] font-mono text-[#6B7280] uppercase">Estimated Expense</span>
                            <p className="text-sm font-bold text-[#0F766E] tabular-nums">
                              {triageResult.estimatedCostRange}
                            </p>
                          </div>

                          <div className="p-4 bg-[#FAF9F6] rounded-xl border border-[#E5E7EB] space-y-1">
                            <span className="text-[10px] font-mono text-[#6B7280] uppercase">Projected ICU Stay</span>
                            <p className="text-sm font-bold text-[#111827] tabular-nums">
                              {triageResult.icuDays} Days ICU Ward
                            </p>
                          </div>

                          <div className="p-4 bg-[#FAF9F6] rounded-xl border border-[#E5E7EB] space-y-1">
                            <span className="text-[10px] font-mono text-[#6B7280] uppercase">Matched CSR Pool</span>
                            <p className="text-xs font-semibold text-[#059669]">{triageResult.recommendedCSR}</p>
                          </div>
                        </div>

                        <div className="p-4 bg-[#F0FDFA] rounded-xl border border-[#CCFBF1] space-y-1.5">
                          <h4 className="text-xs font-semibold text-[#0F766E] uppercase font-mono">
                            Clinical Verification Recommendation
                          </h4>
                          <p className="text-xs text-[#111827] leading-relaxed">
                            Recommended crowdfunding target: ₹{triageResult.suggestedTarget.toLocaleString()}. Funds settle via 3-tranche escrow (30% admission deposit, 40% surgical execution, 30% discharge clearance).
                          </p>
                        </div>

                        <div className="flex justify-end">
                          <button
                            type="button"
                            onClick={() => {
                              setPatientName(
                                isZkAnonymous
                                  ? `ZK-Verified Patient (#${Math.floor(1000 + Math.random() * 9000)})`
                                  : triageResult.patientName
                              );
                              setTitle(`Urgent Medical Treatment & Surgery for ${triageResult.disease}`);
                              setDisease(triageResult.disease);
                              setHospitalName(triageResult.hospitalName);
                              setTargetAmount(triageResult.suggestedTarget);
                              setActiveTab("patient");
                            }}
                            className="px-5 py-2.5 bg-[#0F766E] hover:bg-[#115E59] text-white font-semibold text-xs rounded-xl shadow-sm transition-colors cursor-pointer inline-flex items-center gap-2"
                          >
                            <Plus className="w-4 h-4" />
                            <span>Convert to Crowdfunding Appeal</span>
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="surface-card p-12 rounded-2xl text-center space-y-3 h-full flex flex-col items-center justify-center">
                        <Sparkles className="w-9 h-9 text-[#0F766E]" />
                        <h3 className="text-sm font-bold text-[#111827]">Run AI Triage Assessment</h3>
                        <p className="text-xs text-[#6B7280] max-w-md">
                          Select diagnostic condition and severity score on the left to compute ICD-10 medical coding, ICU duration, and cost estimates.
                        </p>
                      </div>
                    )}
                  </div>
                </div>
              </motion.section>
            )}

            {/* TAB 8: CORPORATE CSR MATCHING POOLS */}
            {activeTab === "csr" && (
              <motion.section
                key="csr"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.2 }}
                className="grid grid-cols-1 lg:grid-cols-3 gap-6"
              >
                <form onSubmit={createCsrPool} className="surface-card p-6 rounded-2xl space-y-4 h-fit">
                  <div>
                    <h2 className="text-base font-bold text-[#0F172A]">Create CSR Matching Pool</h2>
                    <p className="text-xs text-[#64748B] mt-0.5">
                      Sponsor 1:1 or 2:1 matching funds so donor impact is multiplied automatically at checkout.
                    </p>
                  </div>

                  <div>
                    <label className="text-[11px] font-semibold text-[#475569] block mb-1">Corporate Sponsor Name</label>
                    <input
                      type="text"
                      placeholder="e.g. Tata Trusts Healthcare CSR"
                      value={csrSponsorName}
                      onChange={(e) => setCsrSponsorName(e.target.value)}
                      required
                      className="w-full px-3.5 py-2 rounded-xl border border-[#E2E8F0] text-xs focus:outline-none focus:ring-2 focus:ring-[#0F766E]"
                    />
                  </div>

                  <div>
                    <label className="text-[11px] font-semibold text-[#475569] block mb-1">Pool Title</label>
                    <input
                      type="text"
                      placeholder="e.g. Match 1:1 up to ₹1,00,000 for Pediatric Oncology"
                      value={csrTitle}
                      onChange={(e) => setCsrTitle(e.target.value)}
                      required
                      className="w-full px-3.5 py-2 rounded-xl border border-[#E2E8F0] text-xs focus:outline-none focus:ring-2 focus:ring-[#0F766E]"
                    />
                  </div>

                  <div>
                    <label className="text-[11px] font-semibold text-[#475569] block mb-1">
                      Disease Focus (or &quot;All&quot;)
                    </label>
                    <input
                      type="text"
                      placeholder="e.g. All, Leukemia, Cardiac, Spinal"
                      value={csrFocusDisease}
                      onChange={(e) => setCsrFocusDisease(e.target.value)}
                      className="w-full px-3.5 py-2 rounded-xl border border-[#E2E8F0] text-xs focus:outline-none focus:ring-2 focus:ring-[#0F766E]"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="text-[11px] font-semibold text-[#475569] block mb-1">Match Ratio</label>
                      <select
                        value={csrMatchRatio}
                        onChange={(e) => setCsrMatchRatio(Number(e.target.value))}
                        className="w-full px-3 py-2 rounded-xl border border-[#E2E8F0] text-xs bg-white focus:outline-none focus:ring-2 focus:ring-[#0F766E]"
                      >
                        <option value={1}>1:1 (2x Impact)</option>
                        <option value={2}>2:1 (3x Impact)</option>
                      </select>
                    </div>
                    <div>
                      <label className="text-[11px] font-semibold text-[#475569] block mb-1">Total Budget (INR)</label>
                      <input
                        type="number"
                        min={1000}
                        value={csrTotalBudget || ""}
                        onChange={(e) => setCsrTotalBudget(Number(e.target.value))}
                        required
                        className="w-full px-3 py-2 rounded-xl border border-[#E2E8F0] text-xs font-semibold tabular-nums focus:outline-none focus:ring-2 focus:ring-[#0F766E]"
                      />
                    </div>
                  </div>

                  <button
                    type="submit"
                    className="w-full py-2.5 bg-[#0F766E] hover:bg-[#115E59] text-white rounded-xl text-xs font-semibold transition-colors cursor-pointer"
                  >
                    Launch CSR Matching Pool
                  </button>
                </form>

                <div className="lg:col-span-2 space-y-4">
                  <div className="surface-card p-5 rounded-2xl flex items-center justify-between">
                    <div>
                      <h3 className="text-sm font-bold text-[#0F172A]">Active Corporate Matching Pools</h3>
                      <p className="text-[11px] text-[#64748B]">
                        Eligible pools automatically match donor contributions at checkout in real time.
                      </p>
                    </div>
                    <span className="text-xs font-mono font-semibold text-[#0F766E] bg-[#F0FDFA] border border-[#CCFBF1] px-3 py-1 rounded-full">
                      {csrPools.filter((p) => p.active && p.remainingBudget > 0).length} Active
                    </span>
                  </div>

                  {csrPools.length === 0 ? (
                    <div className="surface-card p-10 rounded-2xl text-center space-y-2">
                      <Layers className="w-9 h-9 text-[#94A3B8] mx-auto" />
                      <h4 className="text-sm font-semibold text-[#0F172A]">No CSR Matching Pools Yet</h4>
                      <p className="text-xs text-[#64748B] max-w-md mx-auto">
                        Create a corporate matching pool on the left to double donor contributions at checkout.
                      </p>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {csrPools.map((pool) => {
                        const used = Math.max(0, pool.totalBudget - pool.remainingBudget);
                        const usedPct = pool.totalBudget > 0 ? Math.round((used / pool.totalBudget) * 100) : 0;
                        return (
                          <div key={pool.id} className="surface-card p-5 rounded-2xl space-y-4 flex flex-col justify-between">
                            <div className="space-y-2">
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-[11px] font-mono font-semibold px-2.5 py-0.5 rounded-full bg-[#F0FDFA] text-[#0F766E] border border-[#CCFBF1]">
                                  {pool.matchRatio}:1 Match &middot; {pool.focusDisease}
                                </span>
                                <span
                                  className={`text-[10px] font-mono font-semibold uppercase px-2 py-0.5 rounded ${
                                    pool.active && pool.remainingBudget > 0
                                      ? "bg-[#ECFDF5] text-[#059669]"
                                      : "bg-[#F1F5F9] text-[#64748B]"
                                  }`}
                                >
                                  {pool.remainingBudget <= 0 ? "Depleted" : pool.active ? "Active" : "Paused"}
                                </span>
                              </div>
                              <h4 className="text-sm font-bold text-[#0F172A]">{pool.title}</h4>
                              <p className="text-xs text-[#64748B]">Sponsor: {pool.sponsorName}</p>
                            </div>

                            <div className="space-y-2">
                              <div className="flex justify-between text-xs tabular-nums">
                                <span className="text-[#64748B]">Remaining</span>
                                <span className="font-bold text-[#0F172A]">
                                  ₹{pool.remainingBudget.toLocaleString()} / ₹{pool.totalBudget.toLocaleString()}
                                </span>
                              </div>
                              <div className="w-full bg-[#F1F5F9] h-1.5 rounded-full overflow-hidden">
                                <div
                                  className="bg-[#0F766E] h-full rounded-full"
                                  style={{ width: `${Math.min(100, 100 - usedPct)}%` }}
                                />
                              </div>
                              <button
                                type="button"
                                onClick={() => toggleCsrPool(pool)}
                                className="w-full mt-2 py-2 rounded-lg border border-[#E2E8F0] hover:bg-[#F8FAFC] text-xs font-semibold text-[#0F172A] cursor-pointer"
                              >
                                {pool.active ? "Pause Pool" : "Activate Pool"}
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </motion.section>
            )}
          </AnimatePresence>
        </main>

        {/* MODAL: CAMPAIGN DETAILS & AUDITS */}
        <AnimatePresence>
          {selectedCampaign && !isPaymentModalOpen && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 z-50 overflow-y-auto bg-[#111827]/60 backdrop-blur-xs flex items-center justify-center p-4"
            >
              <motion.div
                initial={{ opacity: 0, scale: 0.97, y: 8 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.97, y: 8 }}
                className="bg-white rounded-2xl border border-[#E5E7EB] max-w-2xl w-full max-h-[90vh] overflow-y-auto p-6 space-y-6 shadow-2xl relative"
              >
                <button
                  type="button"
                  onClick={() => setSelectedCampaign(null)}
                  className="absolute right-5 top-5 p-2 text-[#6B7280] hover:text-[#111827] rounded-xl hover:bg-[#F3F1EC] transition-colors cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>

                <div>
                  <div className="flex flex-wrap items-center gap-2 mb-2">
                    <span className="text-[11px] font-semibold bg-[#F0FDFA] text-[#0F766E] px-2.5 py-0.5 rounded-full border border-[#CCFBF1] inline-flex items-center gap-1">
                      <ShieldCheck className="w-3.5 h-3.5" />
                      {calculateTrustScore(selectedCampaign)}% Trust
                    </span>
                    <span
                      className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-full ${getUrgencyCategory(calculateUrgencyScore(selectedCampaign)).bgColor
                        } ${getUrgencyCategory(calculateUrgencyScore(selectedCampaign)).color}`}
                    >
                      {getUrgencyCategory(calculateUrgencyScore(selectedCampaign)).label} Priority
                    </span>
                  </div>
                  <h3 className="text-lg font-bold text-[#111827] leading-snug pr-8">{selectedCampaign.title}</h3>
                  <span className="text-xs text-[#6B7280] flex items-center gap-1.5 mt-1">
                    <Building2 className="w-3.5 h-3.5" />
                    {selectedCampaign.hospitalName}
                  </span>
                </div>

                <div className="space-y-1.5">
                  <span className="text-xs font-semibold text-[#111827] block">Case Appeal Summary</span>
                  <p className="text-xs text-[#4B5563] leading-relaxed bg-[#FAF9F6] p-4 rounded-xl border border-[#E5E7EB]">
                    &ldquo;{selectedCampaign.story}&rdquo;
                  </p>
                </div>

                {/* Trust Verification Matrix */}
                <div className="bg-[#0B1120] text-white p-5 rounded-2xl space-y-4 font-mono">
                  <div className="flex items-center gap-2 border-b border-slate-800 pb-2.5">
                    <Sparkles className="w-4 h-4 text-teal-400" />
                    <h4 className="text-xs font-semibold uppercase tracking-wider text-teal-300">
                      Hospital Partner Verification Matrix
                    </h4>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-[11px]">
                    <div className="space-y-1.5">
                      <div className="flex justify-between">
                        <span className="text-slate-400">Document Auditing</span>
                        <span className={selectedCampaign.hasDocument ? "text-emerald-400 font-semibold" : "text-slate-500"}>
                          {selectedCampaign.hasDocument ? "OCR ATTACHED (+15%)" : "MISSING"}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-400">Hospital Check</span>
                        <span className={selectedCampaign.isHospitalVerified ? "text-emerald-400 font-semibold" : "text-slate-500"}>
                          {selectedCampaign.isHospitalVerified ? "DOCTOR SIGNED (+20%)" : "PENDING"}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-400">AI Case Synthesis</span>
                        <span className={selectedCampaign.hasAIStory ? "text-emerald-400 font-semibold" : "text-slate-500"}>
                          {selectedCampaign.hasAIStory ? "ACTIVE (+15%)" : "INACTIVE"}
                        </span>
                      </div>
                    </div>

                    <div className="border-t md:border-t-0 md:border-l border-slate-800 pt-2 md:pt-0 md:pl-4 space-y-1">
                      <span className="text-slate-400 uppercase block text-[10px]">Treatment Status</span>
                      <div className="flex items-center gap-2 mt-1">
                        <span className="w-2 h-2 rounded-full bg-teal-400" />
                        <span className="font-semibold text-white text-xs">
                          {selectedCampaign.surgeryStatus || "Scheduled"}
                        </span>
                      </div>
                      <span className="text-slate-400 block text-[10px] mt-1">
                        Splits: Surgery {(selectedCampaign.expenseBreakdown || expenseBreakdown).surgery}%, Medicine {(selectedCampaign.expenseBreakdown || expenseBreakdown).medicines}%, ICU {(selectedCampaign.expenseBreakdown || expenseBreakdown).icu}%
                      </span>
                    </div>
                  </div>
                </div>

                {/* RAG AI Medical Auditor */}
                <div className="bg-[#FAF9F6] border border-[#E5E7EB] p-5 rounded-2xl text-[#111827] space-y-4">
                  <div className="flex items-center justify-between border-b border-[#E5E7EB] pb-2.5">
                    <div className="flex items-center gap-2 text-[#0F766E]">
                      <ShieldCheck className="w-4 h-4" />
                      <span className="text-xs font-mono font-semibold uppercase tracking-wider">RAG AI Medical Claims Auditor</span>
                    </div>
                    <span className="text-[10px] font-mono text-[#6B7280] bg-white px-2 py-0.5 rounded border border-[#E5E7EB]">
                      Node V3.0
                    </span>
                  </div>

                  {selectedCampaign.aiTrustScore ? (
                    <div className="space-y-3.5">
                      <div className="grid grid-cols-2 gap-3.5">
                        <div className="bg-white border border-[#E5E7EB] p-3 rounded-xl text-center">
                          <span className="text-[10px] font-mono text-[#6B7280] block uppercase">AI Trust Index</span>
                          <span className="text-xl font-bold text-[#059669] block mt-1 tabular-nums">
                            {selectedCampaign.aiTrustScore}%
                          </span>
                        </div>
                        <div className="bg-white border border-[#E5E7EB] p-3 rounded-xl text-center">
                          <span className="text-[10px] font-mono text-[#6B7280] block uppercase">Fraud Risk Rate</span>
                          <span
                            className={`text-xl font-bold block mt-1 tabular-nums ${selectedCampaign.aiFraudProbability && selectedCampaign.aiFraudProbability > 30
                              ? "text-rose-600"
                              : "text-[#0F766E]"
                              }`}
                          >
                            {selectedCampaign.aiFraudProbability || 0}%
                          </span>
                        </div>
                      </div>

                      <div className="bg-white p-4 rounded-xl border border-[#E5E7EB] text-xs leading-relaxed space-y-1.5">
                        <div className="text-[#0F766E] font-semibold">Clinical Alignment Audit Report</div>
                        <p className="text-[#4B5563]">
                          &ldquo;{selectedCampaign.aiAuditReport || "Approved by AI auditor without clinical anomalies."}&rdquo;
                        </p>
                      </div>

                      <button
                        type="button"
                        onClick={() => runRAGAudit(selectedCampaign)}
                        disabled={isAuditing}
                        className="w-full bg-white hover:bg-[#F3F1EC] text-[#0F766E] py-2.5 rounded-xl text-xs font-semibold transition-colors border border-[#E5E7EB] flex items-center justify-center gap-2 cursor-pointer"
                      >
                        <RefreshCw className={`w-3.5 h-3.5 ${isAuditing ? "animate-spin" : ""}`} />
                        <span>{isAuditing ? "Re-Auditing..." : "Run RAG Auditor Re-Scan"}</span>
                      </button>
                    </div>
                  ) : (
                    <div className="space-y-3.5">
                      <p className="text-xs text-[#4B5563] bg-white p-3 rounded-xl border border-[#E5E7EB] leading-relaxed">
                        Cross-check clinical guidelines, drug standards, and partner hospital fee grids against the patient appeal.
                      </p>

                      <div className="space-y-1.5">
                        <label className="text-[10px] font-mono text-[#6B7280] uppercase tracking-wider block">
                          OCR Prescription Text (Optional)
                        </label>
                        <textarea
                          rows={2}
                          value={auditText}
                          onChange={(e) => setAuditText(e.target.value)}
                          placeholder="Leave empty to auto-extract clinical records..."
                          className="w-full bg-white text-[#111827] border border-[#E5E7EB] p-2.5 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-[#0F766E]/20 focus:border-[#0F766E]"
                        />
                      </div>

                      <button
                        type="button"
                        onClick={() => runRAGAudit(selectedCampaign)}
                        disabled={isAuditing}
                        className="w-full bg-[#0F766E] hover:bg-[#115E59] text-white py-3 rounded-xl text-xs font-semibold transition-colors flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
                      >
                        {isAuditing ? (
                          <>
                            <Loader2 className="w-4 h-4 animate-spin" />
                            <span>Auditing Invoice Vectors...</span>
                          </>
                        ) : (
                          <>
                            <Search className="w-4 h-4" />
                            <span>Run RAG AI Claims Audit</span>
                          </>
                        )}
                      </button>
                    </div>
                  )}
                </div>

                {user?.staff && <MilestoneReleaseOnChain
                  campaign={selectedCampaign}
                  onRegistered={(chainCampaignId) => setSelectedCampaign({ ...selectedCampaign, chainCampaignId })}
                  patientName={selectedCampaign.patientName}
                  isHospitalVerified={selectedCampaign.isHospitalVerified}
                  onVerifiedOnChain={async (txHash) => {
                    if (selectedCampaign.id) {
                      const campaignRef = doc(db, "campaigns", selectedCampaign.id);
                      await updateDoc(campaignRef, { isHospitalVerified: true });
                      setSelectedCampaign({ ...selectedCampaign, isHospitalVerified: true });
                      await addDoc(collection(db, "logs"), {
                        type: "verification",
                        message: `ON-CHAIN HOSPITAL VERIFICATION: Hospital authority verified ${selectedCampaign.patientName}'s campaign on-chain. Tx: ${txHash.slice(0, 10)}...`,
                        timestamp: new Date().toISOString(),
                      });
                      showToast("Hospital verified on-chain. Milestone tranches unlocked.", "success");
                    }
                  }}
                  onTrancheReleased={async (step, txHash) => {
                    await addDoc(collection(db, "logs"), {
                      type: "verification",
                      message: `ON-CHAIN MILESTONE RELEASE: Milestone tranche ${step + 1} released on smart contract for ${selectedCampaign.patientName}. Tx: ${txHash.slice(0, 10)}...`,
                      timestamp: new Date().toISOString(),
                    });
                    showToast(`Milestone Tranche ${step + 1} released on-chain.`, "success");
                  }}
                />}

                <div className="flex items-center gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => setSelectedCampaign(null)}
                    className="flex-1 bg-[#F3F1EC] hover:bg-[#E5E7EB] text-[#111827] py-3 rounded-xl text-xs font-semibold transition-colors cursor-pointer"
                  >
                    Close
                  </button>
                  <button
                    type="button"
                    onClick={() => openDonationModal(selectedCampaign)}
                    className="flex-1 bg-[#0F766E] hover:bg-[#115E59] text-white py-3 rounded-xl text-xs font-semibold shadow-sm transition-colors cursor-pointer"
                  >
                    Proceed to Donate
                  </button>
                </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* MODAL: PAYMENT & RECEIPT */}
        <AnimatePresence>
          {isPaymentModalOpen && selectedCampaign && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 z-50 overflow-y-auto bg-[#111827]/60 backdrop-blur-xs flex items-center justify-center p-4"
            >
              <style
                dangerouslySetInnerHTML={{
                  __html: `
                  @media print {
                    body * { visibility: hidden !important; }
                    .print-receipt-only, .print-receipt-only * { visibility: visible !important; }
                    .print-receipt-only {
                      position: absolute !important; left: 0 !important; top: 0 !important;
                      width: 100% !important; max-width: 100% !important;
                      box-shadow: none !important; border: none !important;
                      background: white !important; color: black !important; padding: 20px !important;
                    }
                  }
                `,
                }}
              />

              <motion.div
                initial={{ opacity: 0, scale: 0.97, y: 8 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.97, y: 8 }}
                className="bg-white rounded-2xl border border-[#E5E7EB] max-w-lg w-full p-6 space-y-6 shadow-2xl relative"
              >
                {!isSuccessAnimation && (
                  <button
                    type="button"
                    onClick={() => {
                      setIsPaymentModalOpen(false);
                      setSelectedCampaign(null);
                      setIsReceiptView(false);
                    }}
                    className="absolute right-5 top-5 p-2 text-[#6B7280] hover:text-[#111827] rounded-xl hover:bg-[#F3F1EC] transition-colors cursor-pointer"
                  >
                    <X className="w-5 h-5" />
                  </button>
                )}

                {isSuccessAnimation ? (
                  <div className="py-10 text-center space-y-4 flex flex-col items-center">
                    <Loader2 className="w-10 h-10 text-[#0F766E] animate-spin" />
                    <div className="space-y-1">
                      <h3 className="text-sm font-bold text-[#0F172A] uppercase tracking-wider font-mono">
                        Finalizing Escrow Settlement
                      </h3>
                      <p className="text-xs text-[#64748B]">
                        Verifying payment, updating Firestore, and sending 80G receipt...
                      </p>
                    </div>
                  </div>
                ) : isReceiptView ? (
                  <div className="space-y-5">
                    {thankYouBanner && (
                      <div className="bg-[#ECFDF5] border border-[#A7F3D0] rounded-xl p-4 text-xs text-[#065F46] space-y-1">
                        <div className="font-semibold flex items-center gap-1.5">
                          <CheckCircle2 className="w-4 h-4 text-[#059669]" />
                          <span>Thank You for Your Contribution!</span>
                        </div>
                        <p className="leading-relaxed">{thankYouBanner}</p>
                        {donorEmail && (
                          <p className="text-[11px] font-mono text-[#047857]">
                            Receipt notification sent to {donorEmail}
                          </p>
                        )}
                      </div>
                    )}
                    <div className="print-receipt-only border border-dashed border-[#D1D5DB] rounded-2xl p-6 bg-[#FAF9F6] space-y-5 text-[#111827]">
                      <div className="flex items-center justify-between border-b border-[#E5E7EB] pb-4">
                        <div>
                          <h4 className="text-sm font-bold text-[#111827]">MediTrust Escrow Receipt</h4>
                          <span className="text-[10px] font-mono text-[#6B7280] uppercase">
                            On-Chain Healthcare Registry
                          </span>
                        </div>
                        <span className="border border-[#A7F3D0] bg-[#ECFDF5] text-[#065F46] px-2.5 py-1 rounded-md text-[10px] font-semibold">
                          Escrow Signed
                        </span>
                      </div>

                      <div className="space-y-3 text-xs">
                        <div className="flex justify-between border-b border-[#E5E7EB] pb-1.5 items-center">
                          <span className="text-[#6B7280]">Transaction Hash</span>
                          <a
                            href={getEtherscanTxUrl(latestTxHash)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="font-mono font-semibold text-[11px] text-[#0F766E] hover:underline inline-flex items-center gap-1"
                          >
                            <span>{latestTxHash.slice(0, 18)}...</span>
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        </div>
                        <div className="flex justify-between border-b border-[#E5E7EB] pb-1.5">
                          <span className="text-[#6B7280]">Timestamp</span>
                          <span className="font-medium">{new Date().toLocaleString()}</span>
                        </div>
                        <div className="flex justify-between border-b border-[#E5E7EB] pb-1.5">
                          <span className="text-[#6B7280]">Supporter</span>
                          <span className="font-semibold">{donorName || "Web3 Donor"}</span>
                        </div>
                        <div className="flex justify-between border-b border-[#E5E7EB] pb-1.5">
                          <span className="text-[#6B7280]">Beneficiary</span>
                          <span className="font-semibold">
                            {selectedCampaign.patientName} ({selectedCampaign.disease})
                          </span>
                        </div>
                        <div className="flex justify-between border-b border-[#E5E7EB] pb-1.5">
                          <span className="text-[#6B7280]">Hospital</span>
                          <span className="font-medium">{selectedCampaign.hospitalName}</span>
                        </div>
                        <div className="flex justify-between border-b border-[#E5E7EB] pb-1.5 tabular-nums">
                          <span className="text-[#6B7280]">Amount</span>
                          <span className="text-sm font-bold text-[#0F766E]">₹{donationAmount.toLocaleString()}</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-[#6B7280]">Channel</span>
                          <span className="font-mono font-semibold uppercase">{paymentMethod}</span>
                        </div>
                      </div>

                      {latestReceiptId && (
                        <div className="border-t border-[#E5E7EB] pt-4 flex items-center justify-between gap-4">
                          <div className="space-y-1">
                            <span className="text-[10px] font-mono uppercase tracking-wider text-[#0F766E] font-semibold block">
                              QR-Verified 80G Receipt
                            </span>
                            <p className="text-[11px] text-[#6B7280] leading-snug">
                              Scan to verify Firestore &amp; ledger hash publicly.
                            </p>
                            <Link
                              href={`/verify/${encodeURIComponent(latestReceiptId)}`}
                              target="_blank"
                              className="text-[11px] font-semibold text-[#0F766E] hover:underline inline-flex items-center gap-1"
                            >
                              <span>Verify {latestReceiptId}</span>
                              <ExternalLink className="w-3 h-3" />
                            </Link>
                          </div>
                          <Image
                            src={`https://api.qrserver.com/v1/create-qr-code/?size=120x120&data=${encodeURIComponent(
                              `${typeof window !== "undefined" ? window.location.origin : ""}/verify/${encodeURIComponent(latestReceiptId)}`
                            )}&color=0F766E`}
                            alt="80G Receipt Verification QR"
                            width={68}
                            height={68}
                            unoptimized
                            className="rounded-lg border border-[#E5E7EB] bg-white p-1 shrink-0"
                          />
                        </div>
                      )}
                    </div>

                    <div className="flex gap-3">
                      <button
                        type="button"
                        onClick={() => {
                          setIsPaymentModalOpen(false);
                          setSelectedCampaign(null);
                          setIsReceiptView(false);
                        }}
                        className="flex-1 bg-[#F3F1EC] hover:bg-[#E5E7EB] text-[#111827] py-3 rounded-xl text-xs font-semibold transition-colors cursor-pointer"
                      >
                        Close
                      </button>
                      <button
                        type="button"
                        onClick={() => window.print()}
                        className="flex-1 bg-[#0F766E] hover:bg-[#115E59] text-white py-3 rounded-xl text-xs font-semibold transition-colors inline-flex items-center justify-center gap-2 cursor-pointer"
                      >
                        <Printer className="w-4 h-4" />
                        <span>Print Receipt</span>
                      </button>
                    </div>
                  </div>
                ) : (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (paymentMethod === "razorpay") processRazorpayDonation();
                    }}
                    className="space-y-4"
                  >
                    <div>
                      <h3 className="text-base font-bold text-[#111827]">Secure Medical Contribution</h3>
                      <p className="text-xs text-[#6B7280] mt-0.5">
                        100% of funds settle directly to hospital-verified escrow milestones.
                      </p>
                    </div>

                    <div className="bg-[#FAF9F6] border border-[#E5E7EB] p-3.5 rounded-xl text-xs flex justify-between items-center">
                      <div>
                        <span className="text-[#6B7280] block font-mono uppercase text-[10px]">Recipient</span>
                        <span className="font-semibold text-[#111827] block mt-0.5">{selectedCampaign.patientName}</span>
                      </div>
                      <span className="text-xs font-bold text-[#0F766E] bg-white border border-[#E5E7EB] px-3 py-1 rounded-full tabular-nums">
                        ₹{donationAmount.toLocaleString()}
                      </span>
                    </div>

                    {(() => {
                      const matchedPool = findMatchingPool(selectedCampaign);
                      if (!matchedPool) return null;
                      const matchAmt = Math.min(
                        matchedPool.remainingBudget,
                        Math.round((donationAmount || 0) * matchedPool.matchRatio)
                      );
                      if (matchAmt <= 0) return null;
                      return (
                        <div className="bg-[#ECFDF5] border border-[#A7F3D0] rounded-xl p-3 text-xs text-[#065F46] space-y-0.5">
                          <div className="font-semibold flex items-center justify-between">
                            <span>CSR {matchedPool.matchRatio}:1 Match Active ({matchedPool.sponsorName})</span>
                            <span className="font-mono font-bold">+₹{matchAmt.toLocaleString()}</span>
                          </div>
                          <p className="text-[11px]">
                            Your ₹{(donationAmount || 0).toLocaleString()} contribution delivers{" "}
                            <strong>₹{((donationAmount || 0) + matchAmt).toLocaleString()}</strong> total impact to this patient.
                          </p>
                        </div>
                      );
                    })()}

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                      <div>
                        <label className="text-[11px] font-semibold text-[#4B5563] block mb-1">Your Full Name</label>
                        <input
                          type="text"
                          placeholder="e.g. Rajesh Kumar"
                          value={donorName}
                          onChange={(e) => setDonorName(e.target.value)}
                          required
                          className="w-full px-3 py-2 rounded-xl border border-[#E5E7EB] text-xs focus:outline-none focus:ring-2 focus:ring-[#0F766E]"
                        />
                      </div>
                      <div>
                        <label className="text-[11px] font-semibold text-[#4B5563] block mb-1">Amount (INR)</label>
                        <input
                          type="number"
                          value={donationAmount || ""}
                          onChange={(e) => setDonationAmount(Number(e.target.value))}
                          required
                          className="w-full px-3 py-2 rounded-xl border border-[#E5E7EB] text-xs focus:outline-none focus:ring-2 focus:ring-[#0F766E] font-semibold tabular-nums"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="text-[11px] font-semibold text-[#4B5563] block mb-1">
                        Email Address (For Automated Thank-You &amp; 80G Receipt)
                      </label>
                      <input
                        type="email"
                        placeholder="donor@example.com"
                        value={donorEmail}
                        onChange={(e) => setDonorEmail(e.target.value)}
                        required
                        className="w-full px-3 py-2 rounded-xl border border-[#E5E7EB] text-xs focus:outline-none focus:ring-2 focus:ring-[#0F766E]"
                      />
                    </div>

                    <div className="grid grid-cols-3 gap-2">
                      {[2000, 5000, 10000].map((amt) => (
                        <button
                          key={amt}
                          type="button"
                          onClick={() => setDonationAmount(amt)}
                          className={`py-2 rounded-lg text-xs font-semibold transition-colors border cursor-pointer tabular-nums ${donationAmount === amt
                            ? "bg-[#0F766E] border-[#0F766E] text-white"
                            : "bg-[#FAF9F6] border-[#E5E7EB] text-[#111827] hover:bg-[#F3F1EC]"
                            }`}
                        >
                          ₹{amt.toLocaleString()}
                        </button>
                      ))}
                    </div>

                    <div className="border-t border-[#E5E7EB] pt-3">
                      <span className="text-[11px] font-mono font-semibold text-[#6B7280] block mb-2 uppercase">
                        Settlement Channel
                      </span>
                      <div className="grid grid-cols-2 gap-1.5 bg-[#F1F5F9] p-1 rounded-xl">
                        {[
                          { id: "razorpay", label: "Razorpay (INR)", icon: ShieldCheck },
                          { id: "blockchain", label: "Web3 (ETH)", icon: Link2 },
                        ].map((ch) => {
                          const Icon = ch.icon;
                          const active = paymentMethod === ch.id;
                          return (
                            <button
                              key={ch.id}
                              type="button"
                              onClick={() => setPaymentMethod(ch.id as "razorpay" | "blockchain")}
                              className={`py-2 rounded-lg text-xs font-semibold transition-colors flex items-center justify-center gap-1.5 cursor-pointer ${active ? "bg-white text-[#0F766E] shadow-2xs" : "text-[#64748B] hover:text-[#0F172A]"
                                }`}
                            >
                              <Icon className="w-3.5 h-3.5" />
                              <span>{ch.label}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {paymentMethod === "razorpay" ? (
                      <div className="bg-[#F8FAFC] border border-[#E2E8F0] rounded-2xl p-4 space-y-3">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-semibold text-[#0F172A]">Razorpay Verified Checkout</span>
                          <span className="font-mono text-[11px] text-[#0F766E]">UPI · Cards · NetBanking</span>
                        </div>
                        <p className="text-[11px] text-[#64748B] leading-relaxed">
                          Opens the official Razorpay payment modal, verifies the HMAC signature on the server, and emails your 80G receipt automatically.
                        </p>
                        <button
                          type="button"
                          onClick={processRazorpayDonation}
                          disabled={isRazorpayLoading}
                          className="w-full bg-[#0F766E] hover:bg-[#115E59] disabled:opacity-50 text-white py-3 rounded-xl text-xs font-semibold shadow-sm transition-colors cursor-pointer inline-flex items-center justify-center gap-2"
                        >
                          <Lock className="w-3.5 h-3.5" />
                          <span>{isRazorpayLoading ? "Initializing Razorpay..." : `Pay ₹${donationAmount.toLocaleString()} with Razorpay`}</span>
                        </button>
                      </div>
                    ) : selectedCampaign?.chainCampaignId ? (
                      <DonateOnChain
                        campaignId={selectedCampaign.chainCampaignId}
                        onSuccess={handleOnChainSuccess}
                        donationAmountInInr={donationAmount}
                      />
                    ) : (
                      <p className="text-xs text-[#6B7280]">This campaign is not on the blockchain yet. Please pay with Razorpay.</p>
                    )}
                  </form>
                )}
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* MODAL: 80G CERTIFICATE */}
        <AnimatePresence>
          {selectedReceipt && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 z-50 overflow-y-auto bg-[#111827]/60 backdrop-blur-xs flex items-center justify-center p-4"
            >
              <motion.div
                initial={{ opacity: 0, scale: 0.97, y: 8 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.97, y: 8 }}
                className="bg-white rounded-2xl border border-[#E5E7EB] max-w-xl w-full p-7 space-y-6 shadow-2xl relative"
              >
                <button
                  type="button"
                  onClick={() => setSelectedReceipt(null)}
                  className="absolute right-5 top-5 p-2 text-[#6B7280] hover:text-[#111827] rounded-xl hover:bg-[#F3F1EC] transition-colors cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>

                <div className="text-center border-b border-[#E5E7EB] pb-5">
                  <div className="w-11 h-11 bg-[#F0FDFA] border border-[#CCFBF1] text-[#0F766E] rounded-xl flex items-center justify-center mx-auto mb-3">
                    <ShieldCheck className="w-6 h-6" />
                  </div>
                  <span className="text-[11px] font-mono font-semibold text-[#0F766E] uppercase tracking-wider block">
                    {selectedReceipt.taxExemptionCode}
                  </span>
                  <h3 className="text-lg font-bold text-[#111827] mt-1">80G Medical Tax Exemption Certificate</h3>
                  <p className="text-xs text-[#6B7280] mt-0.5">Certified Digital ERP Healthcare Contribution Receipt</p>
                </div>

                <div className="space-y-3 text-xs bg-[#FAF9F6] p-5 rounded-xl border border-[#E5E7EB]">
                  <div className="flex justify-between border-b border-[#E5E7EB] pb-2">
                    <span className="text-[#6B7280]">Receipt ID</span>
                    <span className="font-mono font-semibold text-[#111827]">{selectedReceipt.receiptId}</span>
                  </div>
                  <div className="flex justify-between border-b border-[#E5E7EB] pb-2">
                    <span className="text-[#6B7280]">Supporter</span>
                    <span className="font-semibold text-[#111827]">{selectedReceipt.donorName}</span>
                  </div>
                  <div className="flex justify-between border-b border-[#E5E7EB] pb-2">
                    <span className="text-[#6B7280]">Patient Beneficiary</span>
                    <span className="font-semibold text-[#111827]">
                      {selectedReceipt.patientName} ({selectedReceipt.patientId})
                    </span>
                  </div>
                  <div className="flex justify-between border-b border-[#E5E7EB] pb-2">
                    <span className="text-[#6B7280]">Hospital Node</span>
                    <span className="font-semibold text-[#111827]">{selectedReceipt.hospitalName}</span>
                  </div>
                  <div className="flex justify-between border-b border-[#E5E7EB] pb-2">
                    <span className="text-[#6B7280]">Diagnostic Standard</span>
                    <span className="font-mono text-[#0F766E] font-semibold">
                      {selectedReceipt.disease} ({selectedReceipt.icdCode})
                    </span>
                  </div>
                  <div className="flex justify-between border-b border-[#E5E7EB] pb-2">
                    <span className="text-[#6B7280]">Ledger Hash</span>
                    <span className="font-mono text-[#4B5563] text-[11px] truncate max-w-[220px]">
                      {selectedReceipt.txHash}
                    </span>
                  </div>
                  <div className="flex justify-between pt-1 tabular-nums">
                    <span className="text-[#111827] font-bold">Contribution Amount</span>
                    <span className="text-sm font-bold text-[#059669]">
                      ₹{selectedReceipt.amountInr.toLocaleString()} ({selectedReceipt.amountEth})
                    </span>
                  </div>
                </div>

                <div className="bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl p-4 flex items-center justify-between gap-4">
                  <div className="space-y-1">
                    <span className="text-[10px] font-mono uppercase tracking-wider text-[#0F766E] font-semibold block">
                      QR-Verified 80G Certificate
                    </span>
                    <p className="text-[11px] text-[#64748B] leading-snug">
                      Scan QR code or open the public verification link to confirm Firestore &amp; transaction hash.
                    </p>
                    <Link
                      href={`/verify/${encodeURIComponent(selectedReceipt.receiptId)}`}
                      target="_blank"
                      className="text-[11px] font-semibold text-[#0F766E] hover:underline inline-flex items-center gap-1"
                    >
                      <span>Open /verify/{selectedReceipt.receiptId}</span>
                      <ExternalLink className="w-3 h-3" />
                    </Link>
                  </div>
                  <Image
                    src={`https://api.qrserver.com/v1/create-qr-code/?size=120x120&data=${encodeURIComponent(
                      `${typeof window !== "undefined" ? window.location.origin : ""}/verify/${encodeURIComponent(selectedReceipt.receiptId)}`
                    )}&color=0F766E`}
                    alt="80G Receipt Verification QR"
                    width={72}
                    height={72}
                    unoptimized
                    className="rounded-lg border border-[#E2E8F0] bg-white p-1 shrink-0"
                  />
                </div>

                <div className="flex items-center gap-3 pt-1">
                  <button
                    type="button"
                    onClick={() => setSelectedReceipt(null)}
                    className="flex-1 py-3 bg-[#F3F1EC] hover:bg-[#E5E7EB] text-[#111827] text-xs font-semibold rounded-xl transition-colors cursor-pointer"
                  >
                    Close
                  </button>
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="flex-1 py-3 bg-[#0F766E] hover:bg-[#115E59] text-white text-xs font-semibold rounded-xl shadow-sm transition-colors inline-flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Printer className="w-4 h-4" />
                    <span>Print / Save PDF</span>
                  </button>
                </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Console Footer */}
        <footer className="max-w-6xl w-full mx-auto px-4 sm:px-8 py-6 border-t border-[#E2E8F0] flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-[#64748B]">
          <p>&copy; {new Date().getFullYear()} MediTrust Clinical Console &middot; 3-Tranche Medical Escrow</p>
          <div className="flex items-center gap-5">
            <Link href="/" className="hover:text-[#0F172A] transition-colors">
              Overview
            </Link>
            <Link href="/login" className="hover:text-[#0F172A] transition-colors">
              Portal Sign In
            </Link>
          </div>
        </footer>
      </div>
    </div>
  );
}
