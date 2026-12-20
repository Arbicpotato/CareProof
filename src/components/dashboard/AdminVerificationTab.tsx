"use client";

import React, { useState } from "react";
import { motion } from "framer-motion";
import { collection, doc, addDoc, updateDoc } from "firebase/firestore";
import { db, auth } from "@/lib/firebase";
import { authFetch } from "@/lib/authFetch";
import { TRANCHES } from "@/lib/escrow";
import { detectFraudRings, type FraudGraphReport } from "@/lib/fraudGraph";
import { Building2, CheckCircle2, Network, AlertTriangle, Loader2, Sparkles, BarChart3, Play } from "lucide-react";
import FraudRingGraphSvg from "./FraudRingGraphSvg";
import type { PatientFeedbackRecord } from "@/app/api/feedback/route";
import { ActivityLog, calculateTrustScore, calculateUrgencyScore, getUrgencyCategory, type UserProfile } from "@/lib/db";
import { AuditedCampaign, NotificationItem, ShowToastFn } from "./types";

interface AdminVerificationTabProps {
  campaigns: AuditedCampaign[];
  logs: ActivityLog[];
  notifications: NotificationItem[];
  showToast: ShowToastFn;
}

export default function AdminVerificationTab({
  campaigns,
  logs,
  notifications,
  showToast,
}: AdminVerificationTabProps) {
  const [adminCampaignId, setAdminCampaignId] = useState<string>("");
  const [expenseBreakdown, setExpenseBreakdown] = useState({
    surgery: 60,
    medicines: 20,
    icu: 20,
  });
  const [surgeryStatus, setSurgeryStatus] = useState<"Scheduled" | "In Progress" | "Completed">("Scheduled");
  const [opsMetrics, setOpsMetrics] = useState<{
    availableBeds: number;
    bedOccupancyPct: number;
    avgOpdWaitMinutes: number;
    lowStockCount: number;
    nearExpiryCount: number;
    pendingClaimsCount: number;
    equipmentFaultsCount: number;
  } | null>(null);
  const [nlQuestion, setNlQuestion] = useState("Which medicines are low on stock and how many claims are pending?");
  const [nlAnswer, setNlAnswer] = useState<{ answer: string; dataSources: string[] } | null>(null);
  const [isNlLoading, setIsNlLoading] = useState(false);
  const [staffUsers, setStaffUsers] = useState<UserProfile[]>([]);
  const [loadingStaff, setLoadingStaff] = useState(false);
  const [demoOutcome, setDemoOutcome] = useState<{ title: string; summary: string } | null>(null);
  const [demoRunning, setDemoRunning] = useState<string | null>(null);
  const [complaints, setComplaints] = useState<PatientFeedbackRecord[]>([]);

  const runDemoScenario = async (scenario: "ela_tamper" | "bigru_alert" | "fraud_ring" | "tranche_email") => {
    setDemoRunning(scenario);
    try {
      const res = await authFetch("/api/demo/scenarios", { scenario });
      const data = await res.json();
      if (res.ok && data.success) {
        setDemoOutcome({ title: data.title, summary: data.summary });
        if (scenario === "fraud_ring" && data.data) {
          setGraphReport(data.data);
        }
        showToast(`${data.title} executed.`, "success");
      } else {
        showToast(data.error || "Demo scenario failed.", "error");
      }
    } finally {
      setDemoRunning(null);
    }
  };

  const loadComplaints = async () => {
    const token = await auth.currentUser?.getIdToken();
    if (!token) return;
    const res = await fetch("/api/feedback", { headers: { Authorization: `Bearer ${token}` } });
    const data = await res.json();
    if (res.ok && Array.isArray(data.items)) setComplaints(data.items);
  };

  const updateComplaintStatus = async (id: string, status: PatientFeedbackRecord["status"]) => {
    const res = await authFetch("/api/feedback", { action: "update_status", id, status });
    if (res.ok) {
      setComplaints((p) => p.map((c) => (c.id === id ? { ...c, status } : c)));
      showToast(`Complaint marked ${status}.`, "success");
    }
  };

  const loadStaffUsers = async () => {
    setLoadingStaff(true);
    try {
      const token = await auth.currentUser?.getIdToken();
      if (!token) return;
      const res = await fetch("/api/staff-verify", {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (res.ok && Array.isArray(data.staffUsers)) setStaffUsers(data.staffUsers);
    } finally {
      setLoadingStaff(false);
    }
  };

  const toggleStaffVerified = async (u: UserProfile) => {
    const res = await authFetch("/api/staff-verify", { uid: u.uid, verified: !u.verified });
    if (res.ok) {
      setStaffUsers((prev) =>
        prev.map((item) => (item.uid === u.uid ? { ...item, verified: !u.verified } : item))
      );
      showToast(`${u.displayName} marked ${!u.verified ? "Verified" : "Pending"}.`, "success");
    } else {
      showToast("Could not update staff verification.", "error");
    }
  };

  const loadOpsAnalytics = async () => {
    try {
      const token = await auth.currentUser?.getIdToken();
      if (!token) return;
      const res = await fetch("/api/ai/orchestrate", {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (res.ok && data.metrics) setOpsMetrics(data.metrics);
    } catch {
      // Silent load
    }
  };

  const askAdminAssistant = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nlQuestion.trim()) return;
    setIsNlLoading(true);
    try {
      const res = await authFetch("/api/ai/orchestrate", {
        action: "ask",
        assistantType: "admin",
        question: nlQuestion,
      });
      const data = await res.json();
      if (res.ok && data.answer) {
        setNlAnswer({ answer: data.answer, dataSources: data.dataSources || [] });
      } else {
        showToast(data.error || "Admin assistant failed.", "error");
      }
    } finally {
      setIsNlLoading(false);
    }
  };

  const effectiveCampaignId = adminCampaignId || campaigns[0]?.id || "";

  const handleSelectCampaign = (nextId: string) => {
    setAdminCampaignId(nextId);
    const target = campaigns.find((c) => c.id === nextId);
    if (target) {
      setSurgeryStatus(target.surgeryStatus || "Scheduled");
      setExpenseBreakdown(target.expenseBreakdown || { surgery: 60, medicines: 20, icu: 20 });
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
        ...(nextStatus && { isFlagged: false }),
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

  const toggleFlag = async (campaign: AuditedCampaign) => {
    const isFlagged = !campaign.isFlagged;
    try {
      await updateDoc(doc(db, "campaigns", campaign.id!), {
        isFlagged,
        ...(isFlagged && { isHospitalVerified: false }),
      });
      await addDoc(collection(db, "logs"), {
        type: "verification",
        message: `Campaign '${campaign.title}' ${isFlagged ? "FLAGGED for review" : "unflagged"}.`,
        timestamp: new Date().toISOString(),
      });
      showToast(isFlagged ? "Campaign flagged." : "Flag removed.", "success");
    } catch (err) {
      console.error("Flag update failed:", err);
      showToast("Could not update the flag.", "error");
    }
  };

  const [releasingId, setReleasingId] = useState<string | null>(null);
  const [graphReport, setGraphReport] = useState<FraudGraphReport | null>(null);
  const [isGraphScanning, setIsGraphScanning] = useState(false);

  const runFraudGraphScan = async () => {
    setIsGraphScanning(true);
    try {
      const token = await auth.currentUser?.getIdToken();
      if (token) {
        const res = await fetch("/api/fraud-graph", {
          headers: { Authorization: `Bearer ${token}` },
        });
        const data = await res.json();
        if (res.ok && data.success) {
          setGraphReport(data);
          showToast(
            data.suspiciousRings?.length
              ? `Graph scan detected ${data.suspiciousRings.length} suspicious cluster(s).`
              : "Graph scan complete: no fraud rings detected.",
            data.suspiciousRings?.length ? "info" : "success"
          );
          return;
        }
      }
      const localReport = detectFraudRings(
        campaigns.filter((c): c is AuditedCampaign & { id: string } => Boolean(c.id))
      );
      setGraphReport(localReport);
      showToast(
        localReport.suspiciousRings.length
          ? `Graph scan detected ${localReport.suspiciousRings.length} suspicious cluster(s).`
          : "Graph scan complete: no fraud rings detected.",
        localReport.suspiciousRings.length ? "info" : "success"
      );
    } catch {
      showToast("Could not complete fraud graph scan.", "error");
    } finally {
      setIsGraphScanning(false);
    }
  };

  const releaseTranche = async (campaign: AuditedCampaign, tranche: number) => {
    if (!window.confirm(`Release tranche ${tranche} (${TRANCHES[tranche - 1]}%) for '${campaign.title}'?`)) return;
    setReleasingId(campaign.id!);
    try {
      const res = await authFetch("/api/escrow/release", { campaignId: campaign.id, tranche });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      showToast(`Tranche ${tranche} released: ₹${data.amount.toLocaleString("en-IN")}.`, "success");
    } catch (err) {
      showToast(err instanceof Error && err.message ? err.message : "Release failed.", "error");
    } finally {
      setReleasingId(null);
    }
  };

  const saveHospitalAllocations = async () => {
    if (!effectiveCampaignId) {
      showToast("Select a campaign to update.", "error");
      return;
    }
    try {
      await updateDoc(doc(db, "campaigns", effectiveCampaignId), {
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

  return (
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
                    <span className="text-[11px] text-[#4B5563] block tabular-nums">
                      {c.aiFraudProbability === undefined
                        ? "AI audit: not run yet"
                        : `Fraud risk ${c.aiFraudProbability}% · ${c.icdCode || "No ICD-10 code"}`}
                      {c.aiMismatchFound !== undefined && (
                        <span className={c.aiMismatchFound ? "font-semibold text-[#B91C1C]" : "text-[#047857]"}>
                          {c.aiMismatchFound ? " · Mismatch found" : " · No mismatch"}
                        </span>
                      )}
                    </span>
                    {c.isHospitalVerified && !c.isFlagged && (
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {TRANCHES.map((percent, i) => {
                          const released = c.releasedTranches ?? 0;
                          return (
                            <button
                              key={i}
                              type="button"
                              disabled={i !== released || releasingId !== null || !c.raisedAmount}
                              onClick={() => releaseTranche(c, i + 1)}
                              className="px-2.5 py-1 rounded-lg text-[11px] font-semibold border border-[#0F766E] text-[#0F766E] cursor-pointer disabled:opacity-40 disabled:cursor-default"
                            >
                              {i < released ? `✓ ${percent}% released` : `Release ${percent}%`}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  <div className="flex items-center gap-3 shrink-0">
                    <div className="text-right tabular-nums">
                      <span className="text-[10px] text-[#6B7280] block font-mono uppercase">Trust</span>
                      <span className="text-xs font-bold text-[#111827]">{trust}%</span>
                    </div>

                    <button
                      type="button"
                      onClick={() => toggleFlag(c)}
                      className={`px-3.5 py-2 rounded-xl text-xs font-semibold border cursor-pointer ${
                        c.isFlagged
                          ? "bg-[#FEF2F2] border-[#FECACA] text-[#B91C1C]"
                          : "bg-white border-[#E5E7EB] text-[#111827] hover:bg-[#F3F1EC]"
                      }`}
                    >
                      {c.isFlagged ? "Flagged" : "Flag"}
                    </button>

                    <button
                      type="button"
                      onClick={() => toggleVerification(c.id!)}
                      className={`px-3.5 py-2 rounded-xl text-xs font-semibold transition-colors border cursor-pointer inline-flex items-center gap-1.5 ${
                        c.isHospitalVerified
                          ? "bg-[#ECFDF5] border-[#A7F3D0] text-[#065F46] hover:bg-[#D1FAE5]"
                          : "bg-white border-[#E5E7EB] text-[#111827] hover:bg-[#F3F1EC]"
                      }`}
                    >
                      {c.isHospitalVerified && <CheckCircle2 className="w-3.5 h-3.5" />}
                      <span>{c.isHospitalVerified ? "Verified" : "Approve & Verify"}</span>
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
                  value={effectiveCampaignId}
                  onChange={(e) => handleSelectCampaign(e.target.value)}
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
                    className={`py-2 rounded-lg text-[11px] font-semibold transition-colors border cursor-pointer ${
                      surgeryStatus === status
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
            disabled={!effectiveCampaignId}
            className="w-full py-2.5 bg-[#0F766E] hover:bg-[#115E59] disabled:opacity-50 text-white rounded-xl text-xs font-semibold transition-colors cursor-pointer"
          >
            Save Allocations to Firestore
          </button>
        </div>
      </div>

      {/* Audit Log */}
      <div className="bg-[#0B1120] text-slate-200 p-6 rounded-2xl shadow-lg font-mono">
        <div className="flex items-center justify-between border-b border-slate-800 pb-3 mb-4">
          <div className="flex items-center gap-2 text-emerald-400">
            <span className="w-2 h-2 rounded-full bg-emerald-400" />
            <span className="text-xs font-semibold uppercase tracking-wider">MediTrust Audit Log</span>
          </div>
        </div>

        <div className="space-y-2 text-[11px] max-h-60 overflow-y-auto">
          {logs.map((log) => {
            return (
              <div
                key={log.id}
                className="flex flex-col md:flex-row md:justify-between border-b border-slate-800/70 py-1.5 hover:bg-slate-900/60 transition-colors px-1 rounded"
              >
                <div className="flex items-start gap-2">
                  <span className="text-teal-400">[{new Date(log.timestamp).toLocaleTimeString()}]</span>
                  <span className="text-slate-300">{log.message}</span>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Graph-Based Fraud Ring Detection */}
      <div className="surface-card p-6 rounded-2xl space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#E5E7EB] pb-3">
          <div>
            <h2 className="text-sm font-bold text-[#111827] flex items-center gap-2">
              <Network className="w-4 h-4 text-[#0F766E]" />
              <span>Entity-Link Fraud Ring Graph Analysis</span>
            </h2>
            <p className="text-[11px] text-[#6B7280] mt-0.5">
              BFS connected-component clustering across campaigns, patientPhone, donors, and hospitalName to catch Sybil appeals and circular self-donations.
            </p>
          </div>
          <button
            type="button"
            onClick={runFraudGraphScan}
            disabled={isGraphScanning}
            className="px-4 py-2 rounded-xl bg-[#0F766E] hover:bg-[#115E59] disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center gap-2 cursor-pointer shrink-0"
          >
            {isGraphScanning ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Network className="w-3.5 h-3.5" />}
            <span>{isGraphScanning ? "Scanning Graph..." : "Scan Entity-Link Graph"}</span>
          </button>
        </div>

        {graphReport && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-3 text-xs font-mono">
              <span className="px-2.5 py-1 rounded-lg bg-[#FAF9F6] border border-[#E5E7EB]">
                Nodes: <strong>{graphReport.totalNodes}</strong>
              </span>
              <span className="px-2.5 py-1 rounded-lg bg-[#FAF9F6] border border-[#E5E7EB]">
                Edges: <strong>{graphReport.totalEdges}</strong>
              </span>
              <span className="px-2.5 py-1 rounded-lg bg-[#FAF9F6] border border-[#E5E7EB]">
                Campaigns: <strong>{graphReport.campaignCount}</strong>
              </span>
              <span
                className={`px-2.5 py-1 rounded-lg border font-bold ${
                  graphReport.suspiciousRings.length > 0
                    ? "bg-rose-50 border-rose-200 text-rose-700"
                    : "bg-emerald-50 border-emerald-200 text-emerald-700"
                }`}
              >
                Suspicious Rings: {graphReport.suspiciousRings.length}
              </span>
            </div>

            {graphReport.suspiciousRings.length === 0 ? (
              <p className="text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-xl p-3">
                No multi-appeal phone clusters or circular self-donation rings detected across current campaigns.
              </p>
            ) : (
              <div className="space-y-2.5">
                {graphReport.suspiciousRings.map((ring) => (
                  <div
                    key={ring.clusterId}
                    className="p-4 rounded-xl border border-rose-200 bg-rose-50/70 space-y-2 text-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 font-bold text-rose-900">
                        <AlertTriangle className="w-4 h-4 text-rose-600" />
                        <span>
                          {ring.clusterId}: {ring.ringType}
                        </span>
                      </div>
                      <span className="px-2.5 py-0.5 rounded-full bg-rose-600 text-white text-[10px] font-mono font-bold">
                        Risk {ring.riskScore}% ({ring.severity})
                      </span>
                    </div>
                    <p className="text-rose-950 leading-relaxed">{ring.evidence}</p>
                    <div className="flex flex-wrap gap-1.5">
                      {ring.sharedEntities.map((ent, idx) => (
                        <span
                          key={idx}
                          className="px-2 py-0.5 rounded bg-white border border-rose-200 text-[10px] font-mono text-rose-800"
                        >
                          {ent}
                        </span>
                      ))}
                      {ring.campaignTitles.map((title, idx) => (
                        <span
                          key={`t-${idx}`}
                          className="px-2 py-0.5 rounded bg-white border border-[#E5E7EB] text-[10px] font-medium text-[#111827]"
                        >
                          Appeal: {title}
                        </span>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
            <FraudRingGraphSvg nodes={graphReport.nodes || []} edges={graphReport.edges || []} />
          </div>
        )}
      </div>

      {/* 1-Click Judge Demo Mode & Patient Complaint Tracker */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="surface-card p-6 rounded-2xl space-y-3">
          <h3 className="text-sm font-bold text-[#111827] flex items-center gap-2">
            <Play className="w-4 h-4 text-[#0F766E]" />
            <span>1-Click Judge Demo Scenarios</span>
          </h3>
          <p className="text-[11px] text-[#6B7280]">
            Run realistic AI/ML walkthroughs without altering real patient campaigns.
          </p>
          <div className="grid grid-cols-2 gap-2 text-xs">
            {[
              { id: "ela_tamper", label: "CNN ELA Forgery" },
              { id: "bigru_alert", label: "Bi-GRU ER Alert" },
              { id: "fraud_ring", label: "Graph Fraud Ring" },
              { id: "tranche_email", label: "Tranche + Email" },
            ].map((sc) => (
              <button
                key={sc.id}
                type="button"
                disabled={demoRunning === sc.id}
                onClick={() => runDemoScenario(sc.id as "ela_tamper" | "bigru_alert" | "fraud_ring" | "tranche_email")}
                className="px-3 py-2 rounded-xl border border-[#E5E7EB] bg-[#FAF9F6] hover:bg-[#F0FDFA] hover:border-[#0F766E] font-semibold text-left cursor-pointer"
              >
                {demoRunning === sc.id ? "Running..." : sc.label}
              </button>
            ))}
          </div>
          {demoOutcome && (
            <div className="p-3 rounded-xl bg-[#F0FDFA] border border-[#CCFBF1] text-xs space-y-0.5">
              <div className="font-bold text-[#0F766E]">{demoOutcome.title}</div>
              <div className="text-[#0F172A]">{demoOutcome.summary}</div>
            </div>
          )}
        </div>

        <div className="surface-card p-6 rounded-2xl space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-[#111827]">Patient Feedback &amp; Complaint Escalations</h3>
            <button
              type="button"
              onClick={loadComplaints}
              className="px-3 py-1.5 rounded-lg border border-[#E5E7EB] text-xs font-semibold cursor-pointer"
            >
              Load Feedback
            </button>
          </div>
          {complaints.length === 0 ? (
            <p className="text-xs text-[#6B7280]">Click Load Feedback to review patient submissions and clinical escalations.</p>
          ) : (
            <div className="space-y-2 max-h-48 overflow-y-auto text-xs">
              {complaints.map((c) => (
                <div key={c.id} className="p-3 rounded-xl border border-[#E5E7EB] bg-[#FAF9F6] space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-[#111827]">{c.subject} ({c.category})</span>
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-bold uppercase ${c.severity === "escalated_clinical_review" ? "bg-rose-100 text-rose-800" : "bg-white border border-[#E5E7EB]"}`}>
                      {c.status}
                    </span>
                  </div>
                  <p className="text-[#475569]">{c.message}</p>
                  <div className="flex gap-1.5">
                    {(["investigating", "resolved"] as const).map((st) => (
                      <button
                        key={st}
                        type="button"
                        onClick={() => updateComplaintStatus(c.id, st)}
                        className="px-2.5 py-1 rounded bg-white border border-[#E5E7EB] font-semibold cursor-pointer capitalize"
                      >
                        Mark {st}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Operational Analytics & Natural-Language Admin Assistant */}
      <div className="surface-card p-6 rounded-2xl space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#E5E7EB] pb-3">
          <div>
            <h2 className="text-sm font-bold text-[#111827] flex items-center gap-2">
              <BarChart3 className="w-4 h-4 text-[#0F766E]" />
              <span>Operational Analytics &amp; AI Operations Assistant</span>
            </h2>
            <p className="text-[11px] text-[#6B7280] mt-0.5">
              Live hospital bottleneck metrics (bed occupancy, OPD wait times, pharmacy stock, pending claims) + grounded NL assistant.
            </p>
          </div>
          <button
            type="button"
            onClick={loadOpsAnalytics}
            className="px-3.5 py-2 rounded-xl border border-[#E5E7EB] bg-white hover:bg-[#F8FAFC] text-xs font-semibold cursor-pointer shrink-0"
          >
            Refresh Ops Metrics
          </button>
        </div>

        {opsMetrics && (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 text-xs">
            <div className="p-3 rounded-xl bg-[#FAF9F6] border border-[#E5E7EB]">
              <span className="text-[10px] font-mono text-[#6B7280] block">Bed Occupancy</span>
              <strong className="text-sm font-mono text-[#0F766E]">{opsMetrics.bedOccupancyPct}%</strong>
            </div>
            <div className="p-3 rounded-xl bg-[#FAF9F6] border border-[#E5E7EB]">
              <span className="text-[10px] font-mono text-[#6B7280] block">Avail Beds</span>
              <strong className="text-sm font-mono text-[#111827]">{opsMetrics.availableBeds}</strong>
            </div>
            <div className="p-3 rounded-xl bg-[#FAF9F6] border border-[#E5E7EB]">
              <span className="text-[10px] font-mono text-[#6B7280] block">Avg OPD Wait</span>
              <strong className="text-sm font-mono text-[#111827]">{opsMetrics.avgOpdWaitMinutes}m</strong>
            </div>
            <div className="p-3 rounded-xl bg-[#FAF9F6] border border-[#E5E7EB]">
              <span className="text-[10px] font-mono text-[#6B7280] block">Low-Stock Meds</span>
              <strong className="text-sm font-mono text-amber-700">{opsMetrics.lowStockCount}</strong>
            </div>
            <div className="p-3 rounded-xl bg-[#FAF9F6] border border-[#E5E7EB]">
              <span className="text-[10px] font-mono text-[#6B7280] block">Pending Claims</span>
              <strong className="text-sm font-mono text-[#111827]">{opsMetrics.pendingClaimsCount}</strong>
            </div>
            <div className="p-3 rounded-xl bg-[#FAF9F6] border border-[#E5E7EB]">
              <span className="text-[10px] font-mono text-[#6B7280] block">Eq. Faults</span>
              <strong className="text-sm font-mono text-rose-700">{opsMetrics.equipmentFaultsCount}</strong>
            </div>
          </div>
        )}

        <form onSubmit={askAdminAssistant} className="flex flex-col sm:flex-row gap-2 text-xs">
          <input
            type="text"
            value={nlQuestion}
            onChange={(e) => setNlQuestion(e.target.value)}
            placeholder="Ask about bed occupancy, OPD wait times, low-stock meds, or pending claims..."
            className="flex-1 px-3.5 py-2 rounded-xl border border-[#E5E7EB] bg-[#FAF9F6]"
          />
          <button
            type="submit"
            disabled={isNlLoading}
            className="px-4 py-2 rounded-xl bg-[#0F766E] hover:bg-[#115E59] disabled:opacity-60 text-white font-semibold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
          >
            {isNlLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
            <span>Ask Operations AI</span>
          </button>
        </form>

        {nlAnswer && (
          <div className="p-4 rounded-xl bg-[#F0FDFA] border border-[#CCFBF1] text-xs space-y-1.5">
            <p className="text-[#0F172A] leading-relaxed">{nlAnswer.answer}</p>
            <p className="text-[10px] font-mono text-[#0F766E]">
              Sources: {nlAnswer.dataSources.join(", ")}
            </p>
          </div>
        )}
      </div>

      {/* Staff Account Verification */}
      <div className="surface-card p-6 rounded-2xl space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#E5E7EB] pb-3">
          <div>
            <h3 className="text-sm font-bold text-[#111827]">Staff Account Verification (Doctors, Nurses &amp; Dept Staff)</h3>
            <p className="text-[11px] text-[#6B7280]">
              Approve newly registered hospital staff accounts (<code className="font-mono">users/&#123;uid&#125;.verified</code>).
            </p>
          </div>
          <button
            type="button"
            onClick={loadStaffUsers}
            disabled={loadingStaff}
            className="px-3.5 py-2 rounded-xl border border-[#E5E7EB] bg-white hover:bg-[#F8FAFC] text-xs font-semibold cursor-pointer shrink-0"
          >
            {loadingStaff ? "Loading..." : "Load Staff Accounts"}
          </button>
        </div>

        {staffUsers.length > 0 && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 text-xs">
            {staffUsers.map((u) => (
              <div key={u.uid} className="p-3 rounded-xl border border-[#E5E7EB] bg-[#FAF9F6] flex items-center justify-between gap-2">
                <div>
                  <span className="font-bold text-[#111827]">{u.displayName}</span>
                  <span className="text-[#6B7280] block text-[11px]">
                    {u.email} · <span className="font-mono uppercase">{u.role}</span>
                    {u.licenseId ? ` · ${u.licenseId}` : ""}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => toggleStaffVerified(u)}
                  className={`px-3 py-1.5 rounded-lg font-semibold cursor-pointer shrink-0 ${
                    u.verified
                      ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                      : "bg-[#0F766E] text-white"
                  }`}
                >
                  {u.verified ? "Verified" : "Approve Staff"}
                </button>
              </div>
            ))}
          </div>
        )}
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
            No instant alerts dispatched yet. Complete a donation, release a milestone, or dispatch an ambulance to see
            live events.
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
                  <p className="text-[#0F172A] leading-snug">{n.alertMessage || n.thankYouMessage}</p>
                </div>
                <div className="text-right shrink-0 space-y-0.5">
                  <span
                    className={`text-[10px] font-mono font-semibold uppercase block ${
                      (n.deliveryStatus || n.emailStatus) === "sent" ? "text-[#059669]" : "text-[#64748B]"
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
  );
}
