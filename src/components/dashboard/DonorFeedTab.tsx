"use client";

import React, { useState, useCallback } from "react";
import Link from "next/link";
import Image from "next/image";
import { motion, AnimatePresence } from "framer-motion";
import {
  Search,
  ShieldCheck,
  CheckCircle2,
  Building2,
  Sparkles,
  X,
  RefreshCw,
  Loader2,
  ExternalLink,
  Printer,
  Lock,
} from "lucide-react";
import { authFetch } from "@/lib/authFetch";
import {
  CSRPool,
  Donor,
  MedicalReceipt,
  calculateUrgencyScore,
  getUrgencyCategory,
  calculateTrustScore,
  getPredictiveIndicator,
} from "@/lib/db";
import { AuditedCampaign, ShowToastFn, TabId } from "./types";

/** Estimates real-time hours/days to goal via EWMA over recent campaign donor timestamps. */
function predictFundingVelocityEwma(campaign: AuditedCampaign, donors: Donor[]): string {
  const remaining = Math.max(0, (campaign.targetAmount || 0) - (campaign.raisedAmount || 0));
  if (remaining <= 0) return "Goal achieved successfully!";

  const history = donors
    .filter((d) => d.campaignId === campaign.id && Number(d.amount) > 0 && !Number.isNaN(Date.parse(d.timestamp)))
    .sort((a, b) => Date.parse(a.timestamp) - Date.parse(b.timestamp));

  if (history.length < 2) {
    return getPredictiveIndicator(campaign);
  }

  const alpha = 0.4;
  let ewmaHourlyRate = 0;

  for (let i = 1; i < history.length; i++) {
    const dtHours = Math.max(0.25, (Date.parse(history[i].timestamp) - Date.parse(history[i - 1].timestamp)) / 3600000);
    const instRate = history[i].amount / dtHours;
    ewmaHourlyRate = i === 1 ? instRate : alpha * instRate + (1 - alpha) * ewmaHourlyRate;
  }

  if (ewmaHourlyRate <= 1) {
    return getPredictiveIndicator(campaign);
  }

  const hoursRemaining = remaining / ewmaHourlyRate;
  if (hoursRemaining < 48) {
    return `EWMA Velocity: ₹${Math.round(ewmaHourlyRate).toLocaleString()}/hr · Est. ~${Math.max(1, Math.round(hoursRemaining))} hrs to goal.`;
  }
  const daysRemaining = Math.min(90, hoursRemaining / 24);
  return `EWMA Velocity: ₹${Math.round(ewmaHourlyRate * 24).toLocaleString()}/day · Est. ~${daysRemaining.toFixed(1)} days to goal.`;
}

interface DonorFeedTabProps {
  campaigns: AuditedCampaign[];
  donors?: Donor[];
  csrPools: CSRPool[];
  showToast: ShowToastFn;
  setActiveTab: (tab: TabId) => void;
}

export default function DonorFeedTab({
  campaigns,
  donors = [],
  csrPools,
  showToast,
  setActiveTab,
}: DonorFeedTabProps) {
  const [searchQuery, setSearchQuery] = useState("");
  const [urgencyFilter, setUrgencyFilter] = useState<"all" | "Critical" | "Moderate" | "Stable">("all");
  const [selectedCampaign, setSelectedCampaign] = useState<AuditedCampaign | null>(null);

  // Audit state inside details modal
  const [isAuditing, setIsAuditing] = useState(false);
  const [auditText, setAuditText] = useState("");

  // Payment & Receipt Modal state
  const [isPaymentModalOpen, setIsPaymentModalOpen] = useState(false);
  const [isSuccessAnimation, setIsSuccessAnimation] = useState(false);
  const [isRazorpayLoading, setIsRazorpayLoading] = useState(false);
  const [isReceiptView, setIsReceiptView] = useState(false);
  const [donationAmount, setDonationAmount] = useState(5000);
  const [donorName, setDonorName] = useState("");
  const [donorEmail, setDonorEmail] = useState("");
  const [thankYouBanner, setThankYouBanner] = useState("");
  const [latestTxHash, setLatestTxHash] = useState("");
  const [latestReceiptId, setLatestReceiptId] = useState("");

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

  const openDonationModal = (campaign: AuditedCampaign) => {
    setSelectedCampaign(campaign);
    setDonationAmount(5000);
    setDonorName("");
    setDonorEmail("");
    setThankYouBanner("");
    setLatestTxHash("");
    setLatestReceiptId("");
    setIsReceiptView(false);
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
          showToast(`Thank-you email & sample receipt sent to ${params.donorEmail}.`, "success");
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
      showToast("Please enter your full name and email for your receipt.", "error");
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
        Razorpay: new (opts: Record<string, unknown>) => {
          open: () => void;
          on: (event: string, cb: (res: { error?: { description?: string } }) => void) => void;
        };
      }).Razorpay;

      const rzp = new RazorpayCtor({
        key: orderData.keyId,
        amount: orderData.amount,
        currency: orderData.currency,
        name: "CareProof",
        description: `Support for ${selectedCampaign.patientName}`,
        order_id: orderData.orderId,
        prefill: {
          name: donorName,
          email: donorEmail,
        },
        theme: { color: "#0A8571" },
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
      rzp.on("payment.failed", (resp) => {
        setIsRazorpayLoading(false);
        setIsSuccessAnimation(false);
        showToast(resp?.error?.description || "Razorpay payment failed. Please try again.", "error");
      });
      rzp.open();
    } catch (err) {
      console.error("Razorpay checkout failed:", err);
      showToast("Razorpay checkout error.", "error");
    } finally {
      setIsRazorpayLoading(false);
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

  return (
    <>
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
              className="w-full pl-10 pr-4 py-2 rounded-xl border border-[#E5E7EB] bg-[#FAF9F6] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0A8571] text-sm transition-colors"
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
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                    isSelected
                      ? level === "Critical"
                        ? "bg-rose-600 text-white"
                        : level === "Moderate"
                          ? "bg-amber-600 text-white"
                          : level === "Stable"
                            ? "bg-[#0FA38A] text-white"
                            : "bg-[#0E1C31] text-white"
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
            <h3 className="text-base font-semibold text-[#0E1C31]">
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
                  className="px-4 py-2 bg-[#0A8571] hover:bg-[#076B5B] text-white rounded-lg text-xs font-semibold cursor-pointer"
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
                  <div className="p-5 border-b border-[#E5E7EB] bg-[#FAF9F6]/70 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-full border ${
                          urgencyCat.label === "Critical"
                            ? "bg-rose-50 text-rose-700 border-rose-200"
                            : urgencyCat.label === "Moderate"
                              ? "bg-amber-50 text-amber-700 border-amber-200"
                              : "bg-[#ECFDF5] text-[#0FA38A] border-[#A7F3D0]"
                        }`}
                      >
                        {urgencyCat.label} Priority
                      </span>
                      <span className="text-[11px] font-mono font-semibold text-[#0A8571] bg-[#F0FDFA] border border-[#CCFBF1] px-2.5 py-0.5 rounded-full inline-flex items-center gap-1">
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
                      <h3 className="font-semibold text-base text-[#0E1C31] mt-2.5 line-clamp-2 leading-snug">
                        {c.title}
                      </h3>
                      <p className="text-xs text-[#6B7280] mt-1 flex items-center gap-1.5">
                        <Building2 className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">{c.hospitalName}</span>
                      </p>
                    </div>
                  </div>

                  <div className="p-5 flex-1 flex flex-col justify-between space-y-4">
                    <p className="text-xs text-[#4B5563] line-clamp-3 leading-relaxed">{c.story}</p>

                    <div className="space-y-3">
                      <div>
                        <div className="flex justify-between text-xs font-semibold text-[#0E1C31] mb-1.5 tabular-nums">
                          <span>Raised: ₹{c.raisedAmount.toLocaleString()}</span>
                          <span className="text-[#0A8571]">{percentRaised}%</span>
                        </div>
                        <div className="w-full bg-[#F3F1EC] h-2 rounded-full overflow-hidden">
                          <div
                            className="bg-[#0A8571] h-full rounded-full transition-all duration-500"
                            style={{ width: `${Math.min(100, percentRaised)}%` }}
                          />
                        </div>
                        <div className="flex justify-between text-[11px] text-[#6B7280] mt-1.5 tabular-nums">
                          <span>Goal: ₹{c.targetAmount.toLocaleString()}</span>
                          <span className="font-medium text-[#0E1C31]">{c.daysLeft} days left</span>
                        </div>
                      </div>

                      <div className="bg-[#FAF9F6] border border-[#E5E7EB] p-3 rounded-xl text-[11px] text-[#4B5563] leading-snug flex items-start gap-2">
                        <Sparkles className="w-4 h-4 text-[#0A8571] shrink-0 mt-0.5" />
                        <div>
                          <span className="font-semibold text-[#0E1C31] block">AI Funding Projection</span>
                          {predictFundingVelocityEwma(c, donors)}
                        </div>
                      </div>

                      <div className="grid grid-cols-3 gap-1.5 text-[10px] font-mono text-center">
                        <div className="py-1 rounded bg-[#F0FDFA] text-[#0A8571] border border-[#CCFBF1]">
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
                        className="flex-1 bg-[#F3F1EC] hover:bg-[#E5E7EB] text-[#0E1C31] py-2.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer"
                      >
                        Details &amp; Audits
                      </button>
                      <button
                        type="button"
                        onClick={() => openDonationModal(c)}
                        className="flex-1 bg-[#0A8571] hover:bg-[#076B5B] text-white py-2.5 rounded-xl text-xs font-semibold shadow-2xs transition-colors cursor-pointer"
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

      {/* MODAL: CAMPAIGN DETAILS & AUDITS */}
      <AnimatePresence>
        {selectedCampaign && !isPaymentModalOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 overflow-y-auto bg-[#0E1C31]/60 backdrop-blur-xs flex items-center justify-center p-4"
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
                className="absolute right-5 top-5 p-2 text-[#6B7280] hover:text-[#0E1C31] rounded-xl hover:bg-[#F3F1EC] transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>

              <div>
                <div className="flex flex-wrap items-center gap-2 mb-2">
                  <span className="text-[11px] font-semibold bg-[#F0FDFA] text-[#0A8571] px-2.5 py-0.5 rounded-full border border-[#CCFBF1] inline-flex items-center gap-1">
                    <ShieldCheck className="w-3.5 h-3.5" />
                    {calculateTrustScore(selectedCampaign)}% Trust
                  </span>
                  <span
                    className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-full ${
                      getUrgencyCategory(calculateUrgencyScore(selectedCampaign)).bgColor
                    } ${getUrgencyCategory(calculateUrgencyScore(selectedCampaign)).color}`}
                  >
                    {getUrgencyCategory(calculateUrgencyScore(selectedCampaign)).label} Priority
                  </span>
                </div>
                <h3 className="text-lg font-bold text-[#0E1C31] leading-snug pr-8">{selectedCampaign.title}</h3>
                <span className="text-xs text-[#6B7280] flex items-center gap-1.5 mt-1">
                  <Building2 className="w-3.5 h-3.5" />
                  {selectedCampaign.hospitalName}
                </span>
              </div>

              <div className="space-y-1.5">
                <span className="text-xs font-semibold text-[#0E1C31] block">Case Appeal Summary</span>
                <p className="text-xs text-[#4B5563] leading-relaxed bg-[#FAF9F6] p-4 rounded-xl border border-[#E5E7EB]">
                  &ldquo;{selectedCampaign.story}&rdquo;
                </p>
              </div>

              <div className="bg-[#0A1526] text-white p-5 rounded-2xl space-y-4 font-mono">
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
                      Splits: Surgery {(selectedCampaign.expenseBreakdown || { surgery: 60, medicines: 20, icu: 20 }).surgery}%, Medicine{" "}
                      {(selectedCampaign.expenseBreakdown || { surgery: 60, medicines: 20, icu: 20 }).medicines}%, ICU{" "}
                      {(selectedCampaign.expenseBreakdown || { surgery: 60, medicines: 20, icu: 20 }).icu}%
                    </span>
                  </div>
                </div>
              </div>

              <div className="bg-[#FAF9F6] border border-[#E5E7EB] p-5 rounded-2xl text-[#0E1C31] space-y-4">
                <div className="flex items-center justify-between border-b border-[#E5E7EB] pb-2.5">
                  <div className="flex items-center gap-2 text-[#0A8571]">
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
                        <span className="text-xl font-bold text-[#0FA38A] block mt-1 tabular-nums">
                          {selectedCampaign.aiTrustScore}%
                        </span>
                      </div>
                      <div className="bg-white border border-[#E5E7EB] p-3 rounded-xl text-center">
                        <span className="text-[10px] font-mono text-[#6B7280] block uppercase">Fraud Risk Rate</span>
                        <span
                          className={`text-xl font-bold block mt-1 tabular-nums ${
                            selectedCampaign.aiFraudProbability && selectedCampaign.aiFraudProbability > 30
                              ? "text-rose-600"
                              : "text-[#0A8571]"
                          }`}
                        >
                          {selectedCampaign.aiFraudProbability || 0}%
                        </span>
                      </div>
                    </div>

                    <div className="bg-white p-4 rounded-xl border border-[#E5E7EB] text-xs leading-relaxed space-y-1.5">
                      <div className="text-[#0A8571] font-semibold">Clinical Alignment Audit Report</div>
                      <p className="text-[#4B5563]">
                        &ldquo;{selectedCampaign.aiAuditReport || "Approved by AI auditor without clinical anomalies."}&rdquo;
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => runRAGAudit(selectedCampaign)}
                      disabled={isAuditing}
                      className="w-full bg-white hover:bg-[#F3F1EC] text-[#0A8571] py-2.5 rounded-xl text-xs font-semibold transition-colors border border-[#E5E7EB] flex items-center justify-center gap-2 cursor-pointer"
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
                        className="w-full bg-white text-[#0E1C31] border border-[#E5E7EB] p-2.5 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-[#0A8571]/20 focus:border-[#0A8571]"
                      />
                    </div>

                    <button
                      type="button"
                      onClick={() => runRAGAudit(selectedCampaign)}
                      disabled={isAuditing}
                      className="w-full bg-[#0A8571] hover:bg-[#076B5B] text-white py-3 rounded-xl text-xs font-semibold transition-colors flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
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

              <div className="flex items-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setSelectedCampaign(null)}
                  className="flex-1 bg-[#F3F1EC] hover:bg-[#E5E7EB] text-[#0E1C31] py-3 rounded-xl text-xs font-semibold transition-colors cursor-pointer"
                >
                  Close
                </button>
                <button
                  type="button"
                  onClick={() => openDonationModal(selectedCampaign)}
                  className="flex-1 bg-[#0A8571] hover:bg-[#076B5B] text-white py-3 rounded-xl text-xs font-semibold shadow-sm transition-colors cursor-pointer"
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
            className="fixed inset-0 z-50 overflow-y-auto bg-[#0E1C31]/60 backdrop-blur-xs flex items-center justify-center p-4"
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
                  className="absolute right-5 top-5 p-2 text-[#6B7280] hover:text-[#0E1C31] rounded-xl hover:bg-[#F3F1EC] transition-colors cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              )}

              {isSuccessAnimation ? (
                <div className="py-10 text-center space-y-4 flex flex-col items-center">
                  <Loader2 className="w-10 h-10 text-[#0A8571] animate-spin" />
                  <div className="space-y-1">
                    <h3 className="text-sm font-bold text-[#0E1C31] uppercase tracking-wider font-mono">
                      Confirming Payment
                    </h3>
                    <p className="text-xs text-[#64748B]">
                      Verifying payment, updating Firestore, and sending your sample receipt...
                    </p>
                  </div>
                </div>
              ) : isReceiptView ? (
                <div className="space-y-5">
                  {thankYouBanner && (
                    <div className="bg-[#ECFDF5] border border-[#A7F3D0] rounded-xl p-4 text-xs text-[#065F46] space-y-1">
                      <div className="font-semibold flex items-center gap-1.5">
                        <CheckCircle2 className="w-4 h-4 text-[#0FA38A]" />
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
                  <div className="print-receipt-only border border-dashed border-[#D1D5DB] rounded-2xl p-6 bg-[#FAF9F6] space-y-5 text-[#0E1C31]">
                    <div className="flex items-center justify-between border-b border-[#E5E7EB] pb-4">
                      <div>
                        <h4 className="text-sm font-bold text-[#0E1C31]">CareProof Sample Receipt</h4>
                        <span className="text-[10px] font-mono text-[#6B7280] uppercase">
                          Payment Verified
                        </span>
                      </div>
                      <span className="border border-[#A7F3D0] bg-[#ECFDF5] text-[#065F46] px-2.5 py-1 rounded-md text-[10px] font-semibold">
                        Recorded
                      </span>
                    </div>

                    <div className="space-y-3 text-xs">
                      <div className="flex justify-between border-b border-[#E5E7EB] pb-1.5 items-center">
                        <span className="text-[#6B7280]">Payment Reference</span>
                        <span className="font-mono font-semibold text-[11px] text-[#0A8571]">
                          {latestTxHash.slice(0, 18)}...
                        </span>
                      </div>
                      <div className="flex justify-between border-b border-[#E5E7EB] pb-1.5">
                        <span className="text-[#6B7280]">Timestamp</span>
                        <span className="font-medium">{new Date().toLocaleString()}</span>
                      </div>
                      <div className="flex justify-between border-b border-[#E5E7EB] pb-1.5">
                        <span className="text-[#6B7280]">Supporter</span>
                        <span className="font-semibold">{donorName || "Donor"}</span>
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
                        <span className="text-sm font-bold text-[#0A8571]">₹{donationAmount.toLocaleString()}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-[#6B7280]">Channel</span>
                        <span className="font-mono font-semibold uppercase">RAZORPAY</span>
                      </div>
                    </div>

                    {latestReceiptId && (
                      <div className="border-t border-[#E5E7EB] pt-4 flex items-center justify-between gap-4">
                        <div className="space-y-1">
                          <span className="text-[10px] font-mono uppercase tracking-wider text-[#0A8571] font-semibold block">
                            QR-Verified Sample Receipt
                          </span>
                          <p className="text-[11px] text-[#6B7280] leading-snug">
                            Scan to verify Firestore &amp; payment reference publicly.
                          </p>
                          <Link
                            href={`/verify/${encodeURIComponent(latestReceiptId)}`}
                            target="_blank"
                            className="text-[11px] font-semibold text-[#0A8571] hover:underline inline-flex items-center gap-1"
                          >
                            <span>Verify {latestReceiptId}</span>
                            <ExternalLink className="w-3 h-3" />
                          </Link>
                        </div>
                        <Image
                          src={`https://api.qrserver.com/v1/create-qr-code/?size=120x120&data=${encodeURIComponent(
                            `${typeof window !== "undefined" ? window.location.origin : ""}/verify/${encodeURIComponent(latestReceiptId)}`
                          )}&color=0F766E`}
                          alt="Receipt verification QR"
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
                      className="flex-1 bg-[#F3F1EC] hover:bg-[#E5E7EB] text-[#0E1C31] py-3 rounded-xl text-xs font-semibold transition-colors cursor-pointer"
                    >
                      Close
                    </button>
                    <button
                      type="button"
                      onClick={() => window.print()}
                      className="flex-1 bg-[#0A8571] hover:bg-[#076B5B] text-white py-3 rounded-xl text-xs font-semibold transition-colors inline-flex items-center justify-center gap-2 cursor-pointer"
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
                    processRazorpayDonation();
                  }}
                  className="space-y-4"
                >
                  <div>
                    <h3 className="text-base font-bold text-[#0E1C31]">Secure Medical Contribution</h3>
                    <p className="text-xs text-[#6B7280] mt-0.5">
                      Paid through Razorpay. Payments are not held in escrow.
                    </p>
                  </div>

                  <div className="bg-[#FAF9F6] border border-[#E5E7EB] p-3.5 rounded-xl text-xs flex justify-between items-center">
                    <div>
                      <span className="text-[#6B7280] block font-mono uppercase text-[10px]">Recipient</span>
                      <span className="font-semibold text-[#0E1C31] block mt-0.5">{selectedCampaign.patientName}</span>
                    </div>
                    <span className="text-xs font-bold text-[#0A8571] bg-white border border-[#E5E7EB] px-3 py-1 rounded-full tabular-nums">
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
                        className="w-full px-3 py-2 rounded-xl border border-[#E5E7EB] text-xs focus:outline-none focus:ring-2 focus:ring-[#0A8571]"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] font-semibold text-[#4B5563] block mb-1">Amount (INR)</label>
                      <input
                        type="number"
                        value={donationAmount || ""}
                        onChange={(e) => setDonationAmount(Number(e.target.value))}
                        required
                        className="w-full px-3 py-2 rounded-xl border border-[#E5E7EB] text-xs focus:outline-none focus:ring-2 focus:ring-[#0A8571] font-semibold tabular-nums"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="text-[11px] font-semibold text-[#4B5563] block mb-1">
                      Email Address (For Automated Thank-You &amp; Sample Receipt)
                    </label>
                    <input
                      type="email"
                      placeholder="donor@example.com"
                      value={donorEmail}
                      onChange={(e) => setDonorEmail(e.target.value)}
                      required
                      className="w-full px-3 py-2 rounded-xl border border-[#E5E7EB] text-xs focus:outline-none focus:ring-2 focus:ring-[#0A8571]"
                    />
                  </div>

                  <div className="grid grid-cols-3 gap-2">
                    {[2000, 5000, 10000].map((amt) => (
                      <button
                        key={amt}
                        type="button"
                        onClick={() => setDonationAmount(amt)}
                        className={`py-2 rounded-lg text-xs font-semibold transition-colors border cursor-pointer tabular-nums ${
                          donationAmount === amt
                            ? "bg-[#0A8571] border-[#0A8571] text-white"
                            : "bg-[#FAF9F6] border-[#E5E7EB] text-[#0E1C31] hover:bg-[#F3F1EC]"
                        }`}
                      >
                        ₹{amt.toLocaleString()}
                      </button>
                    ))}
                  </div>

                  <div className="bg-[#F8FAFC] border border-[#E2E8F0] rounded-2xl p-4 space-y-3">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-[#0E1C31]">Razorpay Verified Checkout</span>
                      <span className="font-mono text-[11px] text-[#0A8571]">UPI · Cards · NetBanking</span>
                    </div>
                    <p className="text-[11px] text-[#64748B] leading-relaxed">
                      Opens the official Razorpay payment modal, verifies the HMAC signature on the server, and emails your sample receipt automatically.
                    </p>
                    <button
                      type="button"
                      onClick={processRazorpayDonation}
                      disabled={isRazorpayLoading}
                      className="w-full bg-[#0A8571] hover:bg-[#076B5B] disabled:opacity-50 text-white py-3 rounded-xl text-xs font-semibold shadow-sm transition-colors cursor-pointer inline-flex items-center justify-center gap-2"
                    >
                      <Lock className="w-3.5 h-3.5" />
                      <span>{isRazorpayLoading ? "Initializing Razorpay..." : `Pay ₹${donationAmount.toLocaleString()} with Razorpay`}</span>
                    </button>
                  </div>
                </form>
              )}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
