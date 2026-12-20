"use client";

import React, { useState, useEffect } from "react";
import { motion } from "framer-motion";
import { Stethoscope, Sparkles, CheckCircle2, FilePlus2, FlaskConical, Pill, Loader2 } from "lucide-react";
import { auth } from "@/lib/firebase";
import { authFetch } from "@/lib/authFetch";
import type { EncounterRecord } from "@/app/api/encounters/route";
import { ShowToastFn } from "./types";

interface DoctorWorkspaceTabProps {
  showToast: ShowToastFn;
}

export default function DoctorWorkspaceTab({ showToast }: DoctorWorkspaceTabProps) {
  const [encounters, setEncounters] = useState<EncounterRecord[]>([]);
  const [patientName, setPatientName] = useState("");
  const [patientUid, setPatientUid] = useState("");
  const [chiefComplaint, setChiefComplaint] = useState("");
  const [rawNotes, setRawNotes] = useState("");
  const [hpi, setHpi] = useState("");
  const [examination, setExamination] = useState("");
  const [assessment, setAssessment] = useState("");
  const [diagnosisIcd10, setDiagnosisIcd10] = useState("I10");
  const [plan, setPlan] = useState("");
  const [aiDrafted, setAiDrafted] = useState(false);
  const [isDrafting, setIsDrafting] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  // Quick order inputs
  const [labTestName, setLabTestName] = useState("Complete Blood Count (CBC)");
  const [labPriority, setLabPriority] = useState<"routine" | "urgent" | "stat">("routine");
  const [rxMed, setRxMed] = useState("Tab Paracetamol 500mg");
  const [rxDosage, setRxDosage] = useState("1 tablet");
  const [rxTime, setRxTime] = useState("09:00");
  const [taskKind, setTaskKind] = useState<"nursing_task" | "referral">("nursing_task");
  const [taskWard, setTaskWard] = useState("ICU Ward A");
  const [taskInstruction, setTaskInstruction] = useState("");
  const [taskPriority, setTaskPriority] = useState<"routine" | "urgent" | "stat">("urgent");

  const handleAssignCareTask = async () => {
    if (!taskInstruction.trim()) {
      showToast("Enter nursing task or referral instruction.", "error");
      return;
    }
    const res = await authFetch("/api/care-tasks", {
      action: "create",
      kind: taskKind,
      patientName: patientName || "Patient",
      wardOrDepartment: taskWard,
      instruction: taskInstruction,
      priority: taskPriority,
    });
    if (res.ok) {
      setTaskInstruction("");
      showToast(taskKind === "referral" ? "Department referral sent!" : "Nursing task assigned!", "success");
    } else {
      showToast("Could not assign care task.", "error");
    }
  };

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const token = await auth.currentUser?.getIdToken();
        if (!token || !active) return;
        const res = await fetch("/api/encounters", {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!res.ok || !active) return;
        const data = await res.json();
        if (active && Array.isArray(data.encounters)) setEncounters(data.encounters);
      } catch {
        // Silent load
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const handleDraftSoap = async () => {
    if (!chiefComplaint.trim() && !rawNotes.trim()) {
      showToast("Enter chief complaint or raw notes first.", "error");
      return;
    }
    setIsDrafting(true);
    try {
      const res = await authFetch("/api/encounters", {
        action: "draft_ai_soap",
        patientName: patientName || "Patient",
        chiefComplaint,
        rawNotes,
      });
      const data = await res.json();
      if (!res.ok || !data.draft) {
        showToast(data.error || "Could not draft SOAP note.", "error");
        return;
      }
      setHpi(data.draft.hpi || "");
      setExamination(data.draft.examination || "");
      setAssessment(data.draft.assessment || "");
      setDiagnosisIcd10(data.draft.diagnosisIcd10 || "R69");
      setPlan(data.draft.plan || "");
      setAiDrafted(true);
      showToast("AI SOAP draft ready — review & approve before signing.", "info");
    } finally {
      setIsDrafting(false);
    }
  };

  const handleSaveEncounter = async (approve: boolean) => {
    if (!chiefComplaint.trim()) {
      showToast("Chief complaint is required.", "error");
      return;
    }
    setIsSaving(true);
    try {
      const res = await authFetch("/api/encounters", {
        action: "save_encounter",
        patientUid: patientUid || auth.currentUser?.uid,
        patientName: patientName || "Patient",
        chiefComplaint,
        hpi,
        examination,
        assessment,
        diagnosisIcd10,
        plan,
        aiDrafted,
        approve,
      });
      const data = await res.json();
      if (!res.ok || !data.encounter) {
        showToast(data.error || "Failed to save encounter.", "error");
        return;
      }
      setEncounters((prev) => [data.encounter, ...prev]);
      showToast(approve ? "Encounter signed & approved." : "Encounter saved as draft.", "success");
    } finally {
      setIsSaving(false);
    }
  };

  const handleQuickLabOrder = async () => {
    const res = await authFetch("/api/lab", {
      action: "create_order",
      patientUid: patientUid || auth.currentUser?.uid,
      patientName: patientName || "Patient",
      testName: labTestName,
      priority: labPriority,
    });
    const data = await res.json();
    if (res.ok && data.order) {
      showToast(`Lab ordered (${data.order.sampleBarcode})`, "success");
    } else {
      showToast(data.error || "Lab order failed.", "error");
    }
  };

  const handleQuickRx = async () => {
    const res = await authFetch("/api/pharmacy", {
      action: "create_rx",
      patientUid: patientUid || auth.currentUser?.uid,
      patientName: patientName || "Patient",
      items: [
        {
          medicineName: rxMed,
          dosage: rxDosage,
          frequency: "OD",
          scheduledTime: rxTime,
          mealTiming: "After Food",
          durationDays: 5,
        },
      ],
    });
    const data = await res.json();
    if (res.ok && data.prescription) {
      const warnings = data.prescription.allergyWarnings as string[];
      showToast(
        warnings?.length ? `Rx sent with alert: ${warnings[0]}` : "Digital prescription sent to Pharmacy!",
        warnings?.length ? "info" : "success"
      );
    } else {
      showToast(data.error || "Prescription creation failed.", "error");
    }
  };

  return (
    <motion.section
      key="doctor_workspace"
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -8 }}
      transition={{ duration: 0.2 }}
      className="space-y-6"
    >
      <div className="surface-card p-6 rounded-2xl space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#E5E7EB] pb-4">
          <div>
            <h2 className="text-lg font-bold text-[#0E1C31] flex items-center gap-2">
              <Stethoscope className="w-5 h-5 text-[#0A8571]" />
              <span>Doctor Consultation Workspace &amp; AI SOAP Drafter</span>
            </h2>
            <p className="text-xs text-[#6B7280] mt-0.5">
              Convert consultation notes into structured SOAP drafts (physician approval required), and dispatch lab orders or digital e-Rx.
            </p>
          </div>
          <button
            type="button"
            onClick={handleDraftSoap}
            disabled={isDrafting}
            className="px-4 py-2 rounded-xl bg-[#0A8571] hover:bg-[#076B5B] disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center gap-2 cursor-pointer shrink-0"
          >
            {isDrafting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
            <span>{isDrafting ? "Drafting SOAP..." : "AI Draft SOAP Note"}</span>
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <input
            type="text"
            placeholder="Patient Name (e.g. Aarav Sharma)"
            value={patientName}
            onChange={(e) => setPatientName(e.target.value)}
            className="px-3.5 py-2 rounded-xl border border-[#E5E7EB] bg-[#FAF9F6] text-xs outline-none focus:ring-2 focus:ring-[#0A8571]"
          />
          <input
            type="text"
            placeholder="Patient UID (optional, defaults to current)"
            value={patientUid}
            onChange={(e) => setPatientUid(e.target.value)}
            className="px-3.5 py-2 rounded-xl border border-[#E5E7EB] bg-[#FAF9F6] text-xs outline-none focus:ring-2 focus:ring-[#0A8571]"
          />
          <input
            type="text"
            placeholder="ICD-10 Code (e.g. I25.1)"
            value={diagnosisIcd10}
            onChange={(e) => setDiagnosisIcd10(e.target.value)}
            className="px-3.5 py-2 rounded-xl border border-[#E5E7EB] bg-[#FAF9F6] text-xs font-mono outline-none focus:ring-2 focus:ring-[#0A8571]"
          />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <input
            type="text"
            placeholder="Chief Complaint (e.g. Fever & cough x 4 days)"
            value={chiefComplaint}
            onChange={(e) => setChiefComplaint(e.target.value)}
            className="px-3.5 py-2 rounded-xl border border-[#E5E7EB] bg-[#FAF9F6] text-xs outline-none focus:ring-2 focus:ring-[#0A8571]"
          />
          <input
            type="text"
            placeholder="Quick Raw Consultation Notes for AI Drafter..."
            value={rawNotes}
            onChange={(e) => setRawNotes(e.target.value)}
            className="px-3.5 py-2 rounded-xl border border-[#E5E7EB] bg-[#FAF9F6] text-xs outline-none focus:ring-2 focus:ring-[#0A8571]"
          />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <textarea
            rows={3}
            placeholder="History of Present Illness (Subjective)"
            value={hpi}
            onChange={(e) => setHpi(e.target.value)}
            className="px-3.5 py-2 rounded-xl border border-[#E5E7EB] bg-white text-xs outline-none focus:ring-2 focus:ring-[#0A8571]"
          />
          <textarea
            rows={3}
            placeholder="Examination Findings (Objective)"
            value={examination}
            onChange={(e) => setExamination(e.target.value)}
            className="px-3.5 py-2 rounded-xl border border-[#E5E7EB] bg-white text-xs outline-none focus:ring-2 focus:ring-[#0A8571]"
          />
          <textarea
            rows={3}
            placeholder="Clinical Assessment"
            value={assessment}
            onChange={(e) => setAssessment(e.target.value)}
            className="px-3.5 py-2 rounded-xl border border-[#E5E7EB] bg-white text-xs outline-none focus:ring-2 focus:ring-[#0A8571]"
          />
          <textarea
            rows={3}
            placeholder="Treatment & Follow-Up Plan"
            value={plan}
            onChange={(e) => setPlan(e.target.value)}
            className="px-3.5 py-2 rounded-xl border border-[#E5E7EB] bg-white text-xs outline-none focus:ring-2 focus:ring-[#0A8571]"
          />
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2.5">
          <button
            type="button"
            disabled={isSaving}
            onClick={() => handleSaveEncounter(false)}
            className="px-4 py-2 rounded-xl border border-[#E5E7EB] bg-white hover:bg-[#F8FAFC] text-xs font-semibold text-[#0E1C31] inline-flex items-center gap-1.5 cursor-pointer"
          >
            <FilePlus2 className="w-3.5 h-3.5" />
            <span>Save Draft</span>
          </button>
          <button
            type="button"
            disabled={isSaving}
            onClick={() => handleSaveEncounter(true)}
            className="px-4 py-2 rounded-xl bg-[#0A8571] hover:bg-[#076B5B] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span>Approve &amp; Sign Official Record</span>
          </button>
        </div>
      </div>

      {/* Quick Diagnostic & e-Rx Dispatch */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="surface-card p-5 rounded-2xl space-y-3">
          <h3 className="text-sm font-bold text-[#0E1C31] flex items-center gap-2">
            <FlaskConical className="w-4 h-4 text-[#0A8571]" />
            <span>Order Diagnostic Test</span>
          </h3>
          <div className="flex flex-wrap gap-2">
            <input
              type="text"
              value={labTestName}
              onChange={(e) => setLabTestName(e.target.value)}
              className="flex-1 px-3 py-2 rounded-xl border border-[#E5E7EB] bg-[#FAF9F6] text-xs"
            />
            <select
              value={labPriority}
              onChange={(e) => setLabPriority(e.target.value as "routine" | "urgent" | "stat")}
              className="px-3 py-2 rounded-xl border border-[#E5E7EB] bg-white text-xs"
            >
              <option value="routine">Routine</option>
              <option value="urgent">Urgent</option>
              <option value="stat">STAT</option>
            </select>
            <button
              type="button"
              onClick={handleQuickLabOrder}
              className="px-4 py-2 rounded-xl bg-[#0E1C31] text-white text-xs font-semibold cursor-pointer"
            >
              Send to Lab
            </button>
          </div>
        </div>

        <div className="surface-card p-5 rounded-2xl space-y-3">
          <h3 className="text-sm font-bold text-[#0E1C31] flex items-center gap-2">
            <Pill className="w-4 h-4 text-[#0A8571]" />
            <span>Send Digital e-Prescription</span>
          </h3>
          <div className="flex flex-wrap gap-2">
            <input
              type="text"
              value={rxMed}
              onChange={(e) => setRxMed(e.target.value)}
              placeholder="Medicine"
              className="flex-1 px-3 py-2 rounded-xl border border-[#E5E7EB] bg-[#FAF9F6] text-xs"
            />
            <input
              type="text"
              value={rxDosage}
              onChange={(e) => setRxDosage(e.target.value)}
              placeholder="Dosage"
              className="w-24 px-3 py-2 rounded-xl border border-[#E5E7EB] bg-[#FAF9F6] text-xs"
            />
            <input
              type="time"
              value={rxTime}
              onChange={(e) => setRxTime(e.target.value)}
              className="px-3 py-2 rounded-xl border border-[#E5E7EB] bg-[#FAF9F6] text-xs"
            />
            <button
              type="button"
              onClick={handleQuickRx}
              className="px-4 py-2 rounded-xl bg-[#0A8571] text-white text-xs font-semibold cursor-pointer"
            >
              Send to Pharmacy
            </button>
          </div>
        </div>
      </div>

      {/* Recent Encounters */}
      <div className="surface-card p-5 rounded-2xl space-y-3">
        <h3 className="text-sm font-bold text-[#0E1C31]">Recent Clinical Encounters ({encounters.length})</h3>
        {encounters.length === 0 ? (
          <p className="text-xs text-[#6B7280]">No encounters recorded yet.</p>
        ) : (
          <div className="space-y-2">
            {encounters.slice(0, 6).map((enc) => (
              <div key={enc.id} className="p-3 rounded-xl border border-[#E5E7EB] bg-[#FAF9F6] text-xs flex flex-wrap justify-between gap-2">
                <div>
                  <span className="font-bold text-[#0E1C31]">{enc.patientName}</span>
                  <span className="text-[#6B7280] ml-2">({enc.diagnosisIcd10}) · {enc.chiefComplaint}</span>
                </div>
                <span className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-bold uppercase ${enc.status === "approved" ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-700"}`}>
                  {enc.status}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Doctor-to-Nurse Care Tasks & Referrals */}
      <div className="surface-card p-5 rounded-2xl space-y-3">
        <h3 className="text-sm font-bold text-[#0E1C31]">Assign Nursing Task / Department Referral</h3>
        <div className="flex flex-wrap gap-2 text-xs">
          <select
            value={taskKind}
            onChange={(e) => setTaskKind(e.target.value as "nursing_task" | "referral")}
            className="px-3 py-2 rounded-xl border border-[#E5E7EB] bg-white"
          >
            <option value="nursing_task">Nursing Care Task</option>
            <option value="referral">Dept Referral</option>
          </select>
          <input
            type="text"
            placeholder="Ward / Dept (e.g. Cardiology)"
            value={taskWard}
            onChange={(e) => setTaskWard(e.target.value)}
            className="w-40 px-3 py-2 rounded-xl border border-[#E5E7EB] bg-[#FAF9F6]"
          />
          <input
            type="text"
            placeholder="Instruction (e.g. 2-hourly SpO2 + IV Ceftriaxone)"
            value={taskInstruction}
            onChange={(e) => setTaskInstruction(e.target.value)}
            className="flex-1 px-3 py-2 rounded-xl border border-[#E5E7EB] bg-[#FAF9F6]"
          />
          <select
            value={taskPriority}
            onChange={(e) => setTaskPriority(e.target.value as "routine" | "urgent" | "stat")}
            className="px-3 py-2 rounded-xl border border-[#E5E7EB] bg-white"
          >
            <option value="routine">Routine</option>
            <option value="urgent">Urgent</option>
            <option value="stat">STAT</option>
          </select>
          <button
            type="button"
            onClick={handleAssignCareTask}
            className="px-4 py-2 rounded-xl bg-[#0A8571] text-white font-semibold cursor-pointer"
          >
            Assign
          </button>
        </div>
      </div>
    </motion.section>
  );
}
