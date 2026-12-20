"use client";

import React, { useState, useEffect } from "react";
import { motion } from "framer-motion";
import {
  FolderHeart,
  FileCheck2,
  AlertTriangle,
  CalendarClock,
  Receipt,
  Share2,
  Plus,
  CheckCircle2,
  ShieldAlert,
  UploadCloud,
  Loader2,
  UserCheck,
  ShieldCheck,
} from "lucide-react";
import { auth } from "@/lib/firebase";
import { authFetch } from "@/lib/authFetch";
import { toFhirBundle } from "@/lib/fhirAdapter";
import type { PatientProfile, ConsentRecord, UserRole } from "@/lib/db";
import type {
  HealthReportRecord,
  FollowUpRecord,
  BillTransparencyResult,
} from "@/app/api/health-passport/route";
import { ShowToastFn } from "./types";

interface HealthPassportTabProps {
  showToast: ShowToastFn;
}

export default function HealthPassportTab({ showToast }: HealthPassportTabProps) {
  const [reports, setReports] = useState<HealthReportRecord[]>([]);
  const [followUps, setFollowUps] = useState<FollowUpRecord[]>([]);
  const [appointmentsCount, setAppointmentsCount] = useState(0);
  const [medicinesCount, setMedicinesCount] = useState(0);

  // 1. Cross-Hospital Reports + Repeated Test Shield
  const [hospitalName, setHospitalName] = useState("");
  const [testType, setTestType] = useState("");
  const [reportDate, setReportDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [summary, setSummary] = useState("");
  const [amountInr, setAmountInr] = useState<number>(0);
  const [repeatMatch, setRepeatMatch] = useState<HealthReportRecord | null>(null);
  const [isSavingReport, setIsSavingReport] = useState(false);

  // 2. Follow-Up Reminder
  const [followTitle, setFollowTitle] = useState("");
  const [followHospital, setFollowHospital] = useState("");
  const [followDate, setFollowDate] = useState(() => new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10));
  const [followNotes, setFollowNotes] = useState("");

  // 3. Billing & Treatment Transparency Explainer
  const [billText, setBillText] = useState("");
  const [billAnalysis, setBillAnalysis] = useState<BillTransparencyResult | null>(null);
  const [isAnalyzingBill, setIsAnalyzingBill] = useState(false);

  // 4. Patient UHID Identity & Consent Ledger
  const [patientProfile, setPatientProfile] = useState<PatientProfile | null>(null);
  const [pFullName, setPFullName] = useState("");
  const [pPhone, setPPhone] = useState("");
  const [pAbhaId, setPAbhaId] = useState("");
  const [pBloodGroup, setPBloodGroup] = useState("");
  const [pAllergies, setPAllergies] = useState("");
  const [pEmergencyPhone, setPEmergencyPhone] = useState("");
  const [consents, setConsents] = useState<ConsentRecord[]>([]);
  const [consentRole, setConsentRole] = useState<UserRole>("doctor");
  const [consentGranteeName, setConsentGranteeName] = useState("Attending Physician");
  const [fbSubject, setFbSubject] = useState("");
  const [fbMessage, setFbMessage] = useState("");
  const [fbRating, setFbRating] = useState(5);

  const submitFeedback = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await authFetch("/api/feedback", {
      action: "submit",
      subject: fbSubject,
      message: fbMessage,
      rating: fbRating,
    });
    const data = await res.json();
    if (res.ok && data.item) {
      setFbSubject("");
      setFbMessage("");
      showToast(
        data.item.severity === "escalated_clinical_review"
          ? `Complaint classified (${data.item.category}) & escalated for clinical review.`
          : `Feedback submitted (${data.item.category}). Thank you!`,
        data.item.severity === "escalated_clinical_review" ? "info" : "success"
      );
    } else {
      showToast(data.error || "Could not submit feedback.", "error");
    }
  };

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const token = await auth.currentUser?.getIdToken();
        if (!token || !active) return;
        const res = await fetch("/api/health-passport", {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!res.ok || !active) return;
        const data = await res.json();
        if (!active) return;
        setReports(Array.isArray(data.reports) ? data.reports : []);
        setFollowUps(Array.isArray(data.followUps) ? data.followUps : []);
        setAppointmentsCount(Array.isArray(data.appointments) ? data.appointments.length : 0);
        setMedicinesCount(Array.isArray(data.medicines) ? data.medicines.length : 0);

        const [patRes, conRes] = await Promise.all([
          fetch("/api/patients", { headers: { Authorization: `Bearer ${token}` } }),
          fetch("/api/consent", { headers: { Authorization: `Bearer ${token}` } }),
        ]);
        if (patRes.ok && active) {
          const patData = await patRes.json();
          if (patData.profile) {
            const prof = patData.profile as PatientProfile;
            setPatientProfile(prof);
            setPFullName(prof.fullName || "");
            setPPhone(prof.phone || "");
            setPAbhaId(prof.abhaId || "");
            setPBloodGroup(prof.bloodGroup || "");
            setPAllergies((prof.allergies || []).join(", "));
            setPEmergencyPhone(prof.emergencyContactPhone || "");
          }
        }
        if (conRes.ok && active) {
          const conData = await conRes.json();
          if (Array.isArray(conData.records)) setConsents(conData.records);
        }
      } catch {
        // Ignore silent load errors
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const checkRepeatTest = async (value: string) => {
    setTestType(value);
    if (value.trim().length < 3) {
      setRepeatMatch(null);
      return;
    }
    try {
      const res = await authFetch("/api/health-passport", {
        action: "check_repeat",
        testType: value,
      });
      if (res.ok) {
        const data = await res.json();
        setRepeatMatch(data.duplicate || null);
      }
    } catch {
      // Non-fatal
    }
  };

  const handleAddReport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!hospitalName.trim() || !testType.trim()) {
      showToast("Enter hospital/lab name and test/report type.", "error");
      return;
    }
    setIsSavingReport(true);
    try {
      const res = await authFetch("/api/health-passport", {
        action: "add_report",
        hospitalName,
        testType,
        reportDate,
        summary,
        amountInr,
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || "Could not save report.", "error");
        return;
      }
      setReports((prev) => [data.report, ...prev]);
      setHospitalName("");
      setTestType("");
      setSummary("");
      setAmountInr(0);
      setRepeatMatch(null);
      showToast(data.repeatAlert || "Report saved to your Cross-Hospital Health Passport!", data.repeatAlert ? "info" : "success");
    } finally {
      setIsSavingReport(false);
    }
  };

  const shareReportSummary = async (r: HealthReportRecord) => {
    const shareText = `MediTrust Health Passport Report\nTest: ${r.testType}\nHospital/Lab: ${r.hospitalName}\nDate: ${r.reportDate}\nSummary: ${r.summary}`;
    if (navigator.clipboard) {
      await navigator.clipboard.writeText(shareText).catch(() => null);
    }
    showToast(`Copied ${r.testType} summary (${r.hospitalName}) to share with your next doctor!`, "success");
  };

  const handleAddFollowUp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!followTitle.trim() || !followDate) {
      showToast("Enter follow-up title and date.", "error");
      return;
    }
    const res = await authFetch("/api/health-passport", {
      action: "add_followup",
      title: followTitle,
      hospitalName: followHospital,
      followUpDate: followDate,
      notes: followNotes,
    });
    const data = await res.json();
    if (!res.ok) {
      showToast(data.error || "Could not schedule follow-up.", "error");
      return;
    }
    setFollowUps((prev) => [...prev, data.followUp].sort((a, b) => a.followUpDate.localeCompare(b.followUpDate)));
    setFollowTitle("");
    setFollowHospital("");
    setFollowNotes("");
    showToast("Follow-up scheduled & email confirmation sent!", "success");
  };

  const toggleFollowUp = async (id: string) => {
    const res = await authFetch("/api/health-passport", { action: "toggle_followup", id });
    const data = await res.json();
    if (res.ok) {
      setFollowUps((prev) => prev.map((f) => (f.id === id ? { ...f, completed: Boolean(data.completed) } : f)));
    }
  };

  const analyzeBill = async (imageBase64?: string, mimeType?: string) => {
    setIsAnalyzingBill(true);
    try {
      const res = await authFetch("/api/health-passport", {
        action: "explain_bill",
        billText,
        imageBase64,
        mimeType,
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || "Could not analyze bill.", "error");
        return;
      }
      setBillAnalysis(data.analysis);
      showToast("Treatment & billing breakdown ready!", "success");
    } finally {
      setIsAnalyzingBill(false);
    }
  };

  const handleBillFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const base64 = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const r = typeof reader.result === "string" ? reader.result : "";
        resolve(r.includes(",") ? r.split(",")[1] : r);
      };
      reader.onerror = () => reject(new Error("Read error"));
      reader.readAsDataURL(file);
    });
    await analyzeBill(base64, file.type || "image/jpeg");
  };

  const savePatientIdentity = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await authFetch("/api/patients", {
      fullName: pFullName,
      phone: pPhone,
      abhaId: pAbhaId || undefined,
      bloodGroup: pBloodGroup || undefined,
      allergies: pAllergies
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean),
      emergencyContactPhone: pEmergencyPhone || undefined,
    });
    const data = await res.json();
    if (!res.ok) {
      showToast(data.error || "Could not save patient identity.", "error");
      return;
    }
    setPatientProfile(data.profile);
    showToast(
      data.duplicateWarning
        ? `Saved (${data.profile.uhid}). Notice: ${data.duplicateWarning}`
        : `Patient Identity saved (${data.profile.uhid})!`,
      data.duplicateWarning ? "info" : "success"
    );
  };

  const grantConsent = async () => {
    const res = await authFetch("/api/consent", {
      action: "grant",
      granteeRole: consentRole,
      granteeName: consentGranteeName,
      scope: ["records", "labs", "prescriptions"],
      expiresInHours: 720,
    });
    const data = await res.json();
    if (res.ok && data.record) {
      setConsents((prev) => [data.record, ...prev]);
      showToast(`Consent granted to ${consentGranteeName}.`, "success");
    }
  };

  const revokeConsent = async (id: string) => {
    const res = await authFetch("/api/consent", { action: "revoke", id });
    if (res.ok) {
      setConsents((prev) => prev.map((c) => (c.id === id ? { ...c, status: "revoked" } : c)));
      showToast("Consent revoked.", "info");
    }
  };

  return (
    <motion.section
      key="passport"
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -8 }}
      transition={{ duration: 0.2 }}
      className="space-y-6"
    >
      {/* Unified Header */}
      <div className="surface-card p-6 rounded-2xl flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-2 text-xs font-mono font-bold text-[#0F766E] uppercase">
            <FolderHeart className="w-4 h-4" />
            <span>Unified Patient Health Passport</span>
          </div>
          <h2 className="text-lg font-bold text-[#0F172A]">
            Cross-Hospital Reports, Repeat-Test Shield, Follow-Ups &amp; Bill Transparency
          </h2>
          <p className="text-xs text-[#64748B]">
            One portable record across all hospitals—prevent duplicate tests, track follow-ups, and decode unclear hospital bills.
          </p>
        </div>
        <div className="flex flex-wrap gap-2 shrink-0 text-xs font-mono">
          <button
            type="button"
            onClick={() => {
              const bundle = toFhirBundle({ patient: patientProfile, reports });
              const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: "application/fhir+json" });
              const url = URL.createObjectURL(blob);
              const a = document.createElement("a");
              a.href = url;
              a.download = `meditrust-fhir-bundle-${patientProfile?.uhid || "patient"}.json`;
              a.click();
              URL.revokeObjectURL(url);
              showToast("HL7 FHIR R4 / ABDM Bundle exported!", "success");
            }}
            className="px-3 py-1.5 rounded-xl bg-[#0F766E] text-white font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Share2 className="w-3.5 h-3.5" />
            <span>Export FHIR R4</span>
          </button>
          <span className="px-3 py-1.5 rounded-xl bg-[#F0FDFA] border border-[#CCFBF1] text-[#0F766E]">
            {reports.length} Reports
          </span>
          <span className="px-3 py-1.5 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] text-[#334155]">
            {followUps.length + appointmentsCount} Follow-Ups
          </span>
          <span className="px-3 py-1.5 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] text-[#334155]">
            {medicinesCount} Active Meds
          </span>
        </div>
      </div>

      {/* SECTION 1: CROSS-HOSPITAL REPORT VAULT + REPEATED TEST SHIELD */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <form onSubmit={handleAddReport} className="surface-card p-5 rounded-2xl space-y-3.5 h-fit">
          <h3 className="text-xs font-mono font-bold text-[#0F172A] uppercase flex items-center gap-1.5">
            <FileCheck2 className="w-4 h-4 text-[#0F766E]" />
            <span>Add Report from Any Hospital</span>
          </h3>

          {repeatMatch && (
            <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs space-y-1.5">
              <div className="font-bold flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                <span>Repeated Test Detected!</span>
              </div>
              <p className="text-[11px] leading-snug">
                You already took <strong>{repeatMatch.testType}</strong> at{" "}
                <strong>{repeatMatch.hospitalName}</strong> on {repeatMatch.reportDate}. Share it instead of paying again!
              </p>
              <button
                type="button"
                onClick={() => shareReportSummary(repeatMatch)}
                className="px-2.5 py-1 rounded-lg bg-amber-600 text-white text-[11px] font-semibold cursor-pointer"
              >
                Copy Existing Report to Share
              </button>
            </div>
          )}

          <div>
            <label className="text-[11px] font-semibold text-[#475569] block mb-1">Hospital / Diagnostic Lab</label>
            <input
              type="text"
              placeholder="e.g. Lilavati Hospital / Metropolis"
              value={hospitalName}
              onChange={(e) => setHospitalName(e.target.value)}
              required
              className="w-full px-3 py-2 rounded-xl border border-[#E2E8F0] text-xs"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-[11px] font-semibold text-[#475569] block mb-1">Test / Report Name</label>
              <input
                type="text"
                placeholder="e.g. CBC, MRI Brain"
                value={testType}
                onChange={(e) => checkRepeatTest(e.target.value)}
                required
                className="w-full px-3 py-2 rounded-xl border border-[#E2E8F0] text-xs"
              />
            </div>
            <div>
              <label className="text-[11px] font-semibold text-[#475569] block mb-1">Report Date</label>
              <input
                type="date"
                value={reportDate}
                onChange={(e) => setReportDate(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-[#E2E8F0] text-xs font-mono"
              />
            </div>
          </div>
          <div>
            <label className="text-[11px] font-semibold text-[#475569] block mb-1">Key Findings / Summary</label>
            <textarea
              rows={2}
              placeholder="e.g. Hemoglobin 12.4 g/dL, normal platelet count"
              value={summary}
              onChange={(e) => setSummary(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-[#E2E8F0] text-xs"
            />
          </div>
          <button
            type="submit"
            disabled={isSavingReport}
            className="w-full py-2.5 rounded-xl bg-[#0F766E] hover:bg-[#115E59] disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>{isSavingReport ? "Saving..." : "Save to Health Passport"}</span>
          </button>
        </form>

        <div className="lg:col-span-2 surface-card p-5 rounded-2xl space-y-4">
          <div className="flex items-center justify-between border-b border-[#E2E8F0] pb-3">
            <h3 className="text-sm font-bold text-[#0F172A]">Portable Cross-Hospital Reports</h3>
            <span className="text-[11px] text-[#64748B]">Shareable across any hospital to prevent repeat tests</span>
          </div>
          {reports.length === 0 ? (
            <p className="text-xs text-[#64748B] py-6 text-center">
              No reports saved yet. Add a past lab or hospital report on the left to build your portable Health Passport.
            </p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              {reports.map((r) => (
                <div key={r.id} className="p-4 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span className="text-[10px] font-mono text-[#0F766E] font-semibold">{r.reportDate}</span>
                      <h4 className="text-xs font-bold text-[#0F172A]">{r.testType}</h4>
                      <p className="text-[11px] text-[#64748B]">{r.hospitalName}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => shareReportSummary(r)}
                      className="px-2.5 py-1 rounded-lg bg-white border border-[#E2E8F0] hover:bg-[#F0FDFA] text-[11px] font-semibold text-[#0F766E] inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Share2 className="w-3 h-3" />
                      <span>Share</span>
                    </button>
                  </div>
                  <p className="text-[11px] text-[#334155] leading-relaxed">{r.summary}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* SECTION 2: FOLLOW-UP TRACKER & BILLING/TREATMENT TRANSPARENCY */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Follow-Up Appointments & Care Adherence */}
        <div className="surface-card p-5 rounded-2xl space-y-4">
          <div className="flex items-center justify-between border-b border-[#E2E8F0] pb-3">
            <h3 className="text-sm font-bold text-[#0F172A] flex items-center gap-2">
              <CalendarClock className="w-4 h-4 text-[#0F766E]" />
              <span>Follow-Up &amp; Care Reminders</span>
            </h3>
            <span className="text-[11px] font-mono text-[#64748B]">
              {appointmentsCount} Bookings &middot; {medicinesCount} Meds
            </span>
          </div>

          <form onSubmit={handleAddFollowUp} className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <input
              type="text"
              placeholder="Follow-up (e.g. Post-Op Suture Check)"
              value={followTitle}
              onChange={(e) => setFollowTitle(e.target.value)}
              required
              className="px-3 py-2 rounded-xl border border-[#E2E8F0] text-xs"
            />
            <input
              type="date"
              value={followDate}
              onChange={(e) => setFollowDate(e.target.value)}
              required
              className="px-3 py-2 rounded-xl border border-[#E2E8F0] text-xs font-mono"
            />
            <input
              type="text"
              placeholder="Hospital / Doctor"
              value={followHospital}
              onChange={(e) => setFollowHospital(e.target.value)}
              className="px-3 py-2 rounded-xl border border-[#E2E8F0] text-xs"
            />
            <button
              type="submit"
              className="py-2 px-4 rounded-xl bg-[#0F766E] hover:bg-[#115E59] text-white text-xs font-semibold cursor-pointer"
            >
              Schedule Follow-Up Alert
            </button>
          </form>

          <div className="space-y-2 max-h-56 overflow-y-auto">
            {followUps.map((f) => (
              <div
                key={f.id}
                className="p-3 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] flex items-center justify-between gap-3 text-xs"
              >
                <div>
                  <span className="font-mono text-[10px] text-[#0F766E] font-semibold">{f.followUpDate}</span>
                  <p className={`font-semibold ${f.completed ? "line-through text-[#94A3B8]" : "text-[#0F172A]"}`}>
                    {f.title}
                  </p>
                  <span className="text-[11px] text-[#64748B]">{f.hospitalName}</span>
                </div>
                <button
                  type="button"
                  onClick={() => toggleFollowUp(f.id)}
                  className={`px-3 py-1.5 rounded-lg text-[11px] font-semibold cursor-pointer inline-flex items-center gap-1 ${
                    f.completed
                      ? "bg-[#ECFDF5] text-[#059669] border border-[#A7F3D0]"
                      : "bg-white border border-[#E2E8F0] text-[#0F172A]"
                  }`}
                >
                  <CheckCircle2 className="w-3 h-3" />
                  <span>{f.completed ? "Done" : "Complete"}</span>
                </button>
              </div>
            ))}
          </div>
        </div>

        {/* Billing & Treatment Transparency Explainer */}
        <div className="surface-card p-5 rounded-2xl space-y-4">
          <div className="flex items-center justify-between border-b border-[#E2E8F0] pb-3">
            <h3 className="text-sm font-bold text-[#0F172A] flex items-center gap-2">
              <Receipt className="w-4 h-4 text-[#0F766E]" />
              <span>Hospital Bill &amp; Treatment Transparency</span>
            </h3>
            <label className="px-3 py-1.5 rounded-lg bg-[#F0FDFA] border border-[#CCFBF1] text-[#0F766E] text-[11px] font-semibold inline-flex items-center gap-1.5 cursor-pointer">
              <input type="file" accept="image/*,application/pdf" onChange={handleBillFile} className="hidden" />
              <UploadCloud className="w-3.5 h-3.5" />
              <span>Scan Bill Image</span>
            </label>
          </div>

          <div className="space-y-2.5">
            <textarea
              rows={2}
              placeholder="Paste unclear hospital bill items or treatment summary (e.g. OT charges ₹25,000, Misc consumables ₹8,500, CBC ₹1,200)..."
              value={billText}
              onChange={(e) => setBillText(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] text-xs"
            />
            <button
              type="button"
              disabled={isAnalyzingBill}
              onClick={() => analyzeBill()}
              className="w-full py-2.5 rounded-xl bg-[#0F172A] hover:bg-[#1E293B] disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              {isAnalyzingBill && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>{isAnalyzingBill ? "Analyzing Charges..." : "Explain Bill & Flag Hidden Charges"}</span>
            </button>
          </div>

          {billAnalysis && (
            <div className="space-y-3 text-xs">
              <div className="p-3 rounded-xl bg-[#F0FDFA] border border-[#CCFBF1] text-[#0F172A] leading-relaxed">
                <strong className="text-[#0F766E] block mb-0.5">Treatment &amp; Billing Summary</strong>
                {billAnalysis.treatmentExplanation}
              </div>

              <div className="space-y-1.5">
                {billAnalysis.chargeBreakdown.map((c, idx) => (
                  <div key={idx} className="flex items-center justify-between px-3 py-1.5 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0]">
                    <span className="text-[#334155]">{c.category}</span>
                    <div className="flex items-center gap-2 font-mono">
                      <span className="font-bold text-[#0F172A]">₹{Number(c.amountInr || 0).toLocaleString()}</span>
                      <span
                        className={`text-[10px] px-2 py-0.5 rounded font-semibold ${
                          c.status === "Verify" ? "bg-amber-50 text-amber-800" : "bg-[#ECFDF5] text-[#059669]"
                        }`}
                      >
                        {c.status}
                      </span>
                    </div>
                  </div>
                ))}
              </div>

              {billAnalysis.flaggedExtras.length > 0 && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-900 space-y-1">
                  <div className="font-bold flex items-center gap-1.5 text-[11px] uppercase">
                    <ShieldAlert className="w-3.5 h-3.5 text-rose-600" />
                    <span>Charges to Question</span>
                  </div>
                  {billAnalysis.flaggedExtras.map((ex, i) => (
                    <p key={i} className="text-[11px]">
                      &bull; {ex}
                    </p>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Patient UHID Identity & Consent Ledger */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="surface-card p-6 rounded-2xl space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-[#0F172A] flex items-center gap-2">
              <UserCheck className="w-4 h-4 text-[#0F766E]" />
              <span>Patient Identity, Allergies &amp; ABHA</span>
            </h3>
            {patientProfile?.uhid && (
              <span className="px-2.5 py-1 rounded-full bg-[#F0FDFA] border border-[#CCFBF1] text-[#0F766E] text-[10px] font-mono font-bold">
                {patientProfile.uhid}
              </span>
            )}
          </div>
          <form onSubmit={savePatientIdentity} className="space-y-2.5 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <input
                type="text"
                placeholder="Full Name"
                value={pFullName}
                onChange={(e) => setPFullName(e.target.value)}
                required
                className="px-3 py-2 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC]"
              />
              <input
                type="text"
                placeholder="Phone Number"
                value={pPhone}
                onChange={(e) => setPPhone(e.target.value)}
                required
                className="px-3 py-2 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC]"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <input
                type="text"
                placeholder="ABHA ID (optional)"
                value={pAbhaId}
                onChange={(e) => setPAbhaId(e.target.value)}
                className="px-3 py-2 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC]"
              />
              <input
                type="text"
                placeholder="Blood Group (e.g. O+)"
                value={pBloodGroup}
                onChange={(e) => setPBloodGroup(e.target.value)}
                className="px-3 py-2 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC]"
              />
              <input
                type="text"
                placeholder="Emergency Phone"
                value={pEmergencyPhone}
                onChange={(e) => setPEmergencyPhone(e.target.value)}
                className="px-3 py-2 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC]"
              />
            </div>
            <input
              type="text"
              placeholder="Known Allergies (comma-separated, e.g. Penicillin, Sulfa)"
              value={pAllergies}
              onChange={(e) => setPAllergies(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC]"
            />
            <button
              type="submit"
              className="px-4 py-2 rounded-xl bg-[#0F766E] text-white font-semibold cursor-pointer"
            >
              Save Patient Identity
            </button>
          </form>
        </div>

        <div className="surface-card p-6 rounded-2xl space-y-4">
          <h3 className="text-sm font-bold text-[#0F172A] flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-[#0F766E]" />
            <span>Consent &amp; Record Sharing Ledger</span>
          </h3>
          <div className="flex flex-wrap gap-2 text-xs">
            <select
              value={consentRole}
              onChange={(e) => setConsentRole(e.target.value as UserRole)}
              className="px-3 py-2 rounded-xl border border-[#E2E8F0] bg-white"
            >
              <option value="doctor">Doctor</option>
              <option value="nurse">Nurse</option>
              <option value="lab_staff">Lab Staff</option>
              <option value="pharmacist">Pharmacist</option>
              <option value="emergency_staff">Emergency Staff</option>
            </select>
            <input
              type="text"
              value={consentGranteeName}
              onChange={(e) => setConsentGranteeName(e.target.value)}
              placeholder="Provider / Hospital"
              className="flex-1 px-3 py-2 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC]"
            />
            <button
              type="button"
              onClick={grantConsent}
              className="px-4 py-2 rounded-xl bg-[#0F172A] text-white font-semibold cursor-pointer"
            >
              Grant 30-Day Access
            </button>
          </div>
          <div className="space-y-2 max-h-40 overflow-y-auto">
            {consents.length === 0 ? (
              <p className="text-xs text-[#64748B]">No active record-sharing consents granted yet.</p>
            ) : (
              consents.map((c) => (
                <div
                  key={c.id}
                  className="p-2.5 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] flex items-center justify-between gap-2 text-xs"
                >
                  <div>
                    <span className="font-semibold text-[#0F172A]">{c.granteeName}</span>
                    <span className="text-[#64748B] ml-1.5 font-mono text-[10px]">({c.granteeRole})</span>
                  </div>
                  {c.status === "active" ? (
                    <button
                      type="button"
                      onClick={() => c.id && revokeConsent(c.id)}
                      className="px-2.5 py-1 rounded-lg bg-rose-50 text-rose-700 border border-rose-200 font-semibold cursor-pointer"
                    >
                      Revoke
                    </button>
                  ) : (
                    <span className="text-[10px] font-mono text-[#94A3B8] uppercase">Revoked</span>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Unified Chronological Patient Journey Timeline */}
      <div className="surface-card p-6 rounded-2xl space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-[#0F172A] flex items-center gap-2">
            <CalendarClock className="w-4 h-4 text-[#0F766E]" />
            <span>Patient Journey Timeline</span>
          </h3>
          <span className="text-[11px] font-mono text-[#64748B]">Chronological EHR View</span>
        </div>
        {(() => {
          const events = [
            ...(patientProfile
              ? [
                  {
                    date: patientProfile.createdAt.slice(0, 10),
                    kind: "Registration",
                    title: `UHID Issued (${patientProfile.uhid})`,
                    detail: patientProfile.abhaId ? `ABHA Linked: ${patientProfile.abhaId}` : "Digital Health Identity",
                  },
                ]
              : []),
            ...reports.map((r) => ({
              date: r.reportDate,
              kind: "Lab / Report",
              title: `${r.testType} · ${r.hospitalName}`,
              detail: r.summary,
            })),
            ...followUps.map((f) => ({
              date: f.followUpDate,
              kind: f.completed ? "Completed Follow-Up" : "Scheduled Follow-Up",
              title: `${f.title} · ${f.hospitalName}`,
              detail: f.notes || "Follow-up consultation",
            })),
          ].sort((a, b) => b.date.localeCompare(a.date));

          if (events.length === 0) {
            return (
              <p className="text-xs text-[#64748B]">
                Register your Patient Identity or add diagnostic reports/follow-ups to view your unified journey timeline.
              </p>
            );
          }

          return (
            <div className="space-y-2.5 border-l-2 border-[#CCFBF1] pl-4 ml-1">
              {events.slice(0, 10).map((ev, i) => (
                <div key={i} className="text-xs space-y-0.5">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-[10px] font-bold text-[#0F766E]">{ev.date}</span>
                    <span className="px-2 py-0.5 rounded bg-[#F0FDFA] border border-[#CCFBF1] text-[10px] font-semibold text-[#0F766E]">
                      {ev.kind}
                    </span>
                  </div>
                  <p className="font-semibold text-[#0F172A]">{ev.title}</p>
                  <p className="text-[#64748B]">{ev.detail}</p>
                </div>
              ))}
            </div>
          );
        })()}
      </div>

      {/* Patient Feedback & Complaint Escalation */}
      <div className="surface-card p-6 rounded-2xl space-y-3">
        <h3 className="text-sm font-bold text-[#0F172A]">Hospital Feedback &amp; Complaint Escalation</h3>
        <form onSubmit={submitFeedback} className="space-y-2.5 text-xs">
          <div className="flex flex-wrap gap-2">
            <input
              type="text"
              placeholder="Subject (e.g. OPD Wait Time or Billing Query)"
              value={fbSubject}
              onChange={(e) => setFbSubject(e.target.value)}
              required
              className="flex-1 px-3 py-2 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC]"
            />
            <select
              value={fbRating}
              onChange={(e) => setFbRating(Number(e.target.value))}
              className="px-3 py-2 rounded-xl border border-[#E2E8F0] bg-white"
            >
              {[5, 4, 3, 2, 1].map((n) => (
                <option key={n} value={n}>
                  {n} Stars
                </option>
              ))}
            </select>
          </div>
          <textarea
            rows={2}
            placeholder="Describe your experience or clinical concern..."
            value={fbMessage}
            onChange={(e) => setFbMessage(e.target.value)}
            required
            className="w-full px-3 py-2 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC]"
          />
          <button
            type="submit"
            className="px-4 py-2 rounded-xl bg-[#0F766E] text-white font-semibold cursor-pointer"
          >
            Submit Feedback
          </button>
        </form>
      </div>
    </motion.section>
  );
}
