"use client";

import React, { useState, useEffect, useCallback } from "react";
import { motion } from "framer-motion";
import { Activity, BedDouble, Pill, CheckCircle2, LogOut } from "lucide-react";
import { auth } from "@/lib/firebase";
import { authFetch } from "@/lib/authFetch";
import type { AdmissionRecord } from "@/app/api/nursing/route";
import { ShowToastFn } from "./types";

interface NurseStationTabProps {
  showToast: ShowToastFn;
}

export default function NurseStationTab({ showToast }: NurseStationTabProps) {
  const [admissions, setAdmissions] = useState<AdmissionRecord[]>([]);
  const [patientName, setPatientName] = useState("");
  const [ward, setWard] = useState("ICU Ward A");
  const [bedCode, setBedCode] = useState("ICU-104");
  const [vitalsDraft, setVitalsDraft] = useState<Record<string, { spo2: number; hr: number; bp: string; tempC: number }>>({});
  const [marDraft, setMarDraft] = useState<Record<string, { medicine: string; dose: string }>>({});

  const loadAdmissions = useCallback(async () => {
    try {
      const token = await auth.currentUser?.getIdToken();
      if (!token) return;
      const res = await fetch("/api/nursing", {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) return;
      const data = await res.json();
      if (Array.isArray(data.admissions)) setAdmissions(data.admissions);
    } catch {
      // Silent load
    }
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const token = await auth.currentUser?.getIdToken();
        if (!token || !active) return;
        const res = await fetch("/api/nursing", {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!res.ok || !active) return;
        const data = await res.json();
        if (active && Array.isArray(data.admissions)) setAdmissions(data.admissions);
      } catch {
        // Silent load
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const admitPatient = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!patientName.trim()) {
      showToast("Enter patient name to admit.", "error");
      return;
    }
    const res = await authFetch("/api/nursing", {
      action: "admit",
      patientName,
      ward,
      bedCode,
    });
    if (res.ok) {
      setPatientName("");
      showToast("Patient admitted & bed marked occupied.", "success");
      await loadAdmissions();
    } else {
      showToast("Could not admit patient.", "error");
    }
  };

  const recordVitals = async (id: string) => {
    const v = vitalsDraft[id] || { spo2: 97, hr: 82, bp: "120/80", tempC: 37.0 };
    const res = await authFetch("/api/nursing", { action: "record_vitals", id, ...v });
    if (res.ok) {
      showToast(
        v.spo2 < 92 || v.hr > 125
          ? "Vitals logged + Escalation alert sent!"
          : "Vitals recorded.",
        v.spo2 < 92 || v.hr > 125 ? "info" : "success"
      );
      await loadAdmissions();
    }
  };

  const logMar = async (id: string) => {
    const m = marDraft[id];
    if (!m?.medicine?.trim()) {
      showToast("Enter medicine name for MAR.", "error");
      return;
    }
    const res = await authFetch("/api/nursing", {
      action: "log_mar",
      id,
      medicine: m.medicine,
      dose: m.dose || "1 dose",
    });
    if (res.ok) {
      showToast("Medication administration logged.", "success");
      await loadAdmissions();
    }
  };

  const dischargePatient = async (id: string) => {
    const res = await authFetch("/api/nursing", { action: "discharge", id });
    if (res.ok) {
      showToast("Patient discharged — bed moved to cleaning queue.", "info");
      await loadAdmissions();
    }
  };

  const markBedClean = async (id: string) => {
    const res = await authFetch("/api/nursing", { action: "mark_bed_clean", id });
    if (res.ok) {
      showToast("Bed sanitized and marked available.", "success");
      await loadAdmissions();
    }
  };

  return (
    <motion.section
      key="nurse_station"
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -8 }}
      transition={{ duration: 0.2 }}
      className="space-y-6"
    >
      <div className="surface-card p-6 rounded-2xl space-y-4">
        <div className="border-b border-[#E5E7EB] pb-3">
          <h2 className="text-lg font-bold text-[#111827] flex items-center gap-2">
            <BedDouble className="w-5 h-5 text-[#0F766E]" />
            <span>Nursing Station, Ward Beds &amp; Discharge Flow</span>
          </h2>
          <p className="text-xs text-[#6B7280] mt-0.5">
            Admit patients to beds, log vitals &amp; Medication Administration (MAR), and manage bed cleaning/discharge cycles.
          </p>
        </div>

        <form onSubmit={admitPatient} className="flex flex-wrap gap-2 text-xs">
          <input
            type="text"
            placeholder="Patient Name"
            value={patientName}
            onChange={(e) => setPatientName(e.target.value)}
            className="flex-1 px-3 py-2 rounded-xl border border-[#E5E7EB] bg-[#FAF9F6]"
          />
          <input
            type="text"
            placeholder="Ward"
            value={ward}
            onChange={(e) => setWard(e.target.value)}
            className="w-36 px-3 py-2 rounded-xl border border-[#E5E7EB] bg-[#FAF9F6]"
          />
          <input
            type="text"
            placeholder="Bed Code"
            value={bedCode}
            onChange={(e) => setBedCode(e.target.value)}
            className="w-28 px-3 py-2 rounded-xl border border-[#E5E7EB] bg-[#FAF9F6]"
          />
          <button type="submit" className="px-4 py-2 rounded-xl bg-[#0F766E] text-white font-semibold cursor-pointer">
            Admit to Bed
          </button>
        </form>
      </div>

      <div className="space-y-4">
        {admissions.map((adm) => {
          const v = vitalsDraft[adm.id] || { spo2: 97, hr: 82, bp: "120/80", tempC: 37.0 };
          const m = marDraft[adm.id] || { medicine: "", dose: "1 dose" };
          return (
            <div key={adm.id} className="surface-card p-5 rounded-2xl space-y-3 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="text-sm font-bold text-[#111827]">{adm.patientName}</span>
                  <span className="text-[#64748B] ml-2 font-mono">
                    {adm.ward} · {adm.bedCode}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="px-2.5 py-0.5 rounded-full bg-[#F0FDFA] border border-[#CCFBF1] text-[#0F766E] font-mono text-[10px] font-bold uppercase">
                    Bed: {adm.bedState}
                  </span>
                  {adm.status === "admitted" && (
                    <button
                      type="button"
                      onClick={() => dischargePatient(adm.id)}
                      className="px-3 py-1 rounded-lg bg-[#0F172A] text-white font-semibold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <LogOut className="w-3 h-3" />
                      <span>Discharge</span>
                    </button>
                  )}
                  {adm.bedState === "cleaning" && (
                    <button
                      type="button"
                      onClick={() => markBedClean(adm.id)}
                      className="px-3 py-1 rounded-lg bg-emerald-600 text-white font-semibold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <CheckCircle2 className="w-3 h-3" />
                      <span>Mark Clean &amp; Available</span>
                    </button>
                  )}
                </div>
              </div>

              {adm.status === "admitted" && (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 pt-1">
                  <div className="p-3 rounded-xl bg-[#FAF9F6] border border-[#E5E7EB] space-y-2">
                    <div className="font-semibold text-[#111827] flex items-center gap-1.5">
                      <Activity className="w-3.5 h-3.5 text-[#0F766E]" />
                      <span>Record Vitals</span>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      <input
                        type="number"
                        value={v.spo2}
                        onChange={(e) => setVitalsDraft((p) => ({ ...p, [adm.id]: { ...v, spo2: Number(e.target.value) } }))}
                        placeholder="SpO2"
                        className="w-16 px-2 py-1 rounded border border-[#E5E7EB] bg-white"
                      />
                      <input
                        type="number"
                        value={v.hr}
                        onChange={(e) => setVitalsDraft((p) => ({ ...p, [adm.id]: { ...v, hr: Number(e.target.value) } }))}
                        placeholder="HR"
                        className="w-16 px-2 py-1 rounded border border-[#E5E7EB] bg-white"
                      />
                      <input
                        type="text"
                        value={v.bp}
                        onChange={(e) => setVitalsDraft((p) => ({ ...p, [adm.id]: { ...v, bp: e.target.value } }))}
                        placeholder="BP"
                        className="w-20 px-2 py-1 rounded border border-[#E5E7EB] bg-white"
                      />
                      <button
                        type="button"
                        onClick={() => recordVitals(adm.id)}
                        className="px-3 py-1 rounded bg-[#0F766E] text-white font-semibold cursor-pointer"
                      >
                        Log Vitals
                      </button>
                    </div>
                    {adm.vitalsLog?.[0] && (
                      <p className="text-[11px] font-mono text-[#475569]">
                        Last: SpO2 {adm.vitalsLog[0].spo2}% · HR {adm.vitalsLog[0].hr} · BP {adm.vitalsLog[0].bp}
                      </p>
                    )}
                  </div>

                  <div className="p-3 rounded-xl bg-[#FAF9F6] border border-[#E5E7EB] space-y-2">
                    <div className="font-semibold text-[#111827] flex items-center gap-1.5">
                      <Pill className="w-3.5 h-3.5 text-[#0F766E]" />
                      <span>Medication Administration (MAR)</span>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      <input
                        type="text"
                        value={m.medicine}
                        onChange={(e) => setMarDraft((p) => ({ ...p, [adm.id]: { ...m, medicine: e.target.value } }))}
                        placeholder="Medicine given"
                        className="flex-1 px-2 py-1 rounded border border-[#E5E7EB] bg-white"
                      />
                      <input
                        type="text"
                        value={m.dose}
                        onChange={(e) => setMarDraft((p) => ({ ...p, [adm.id]: { ...m, dose: e.target.value } }))}
                        placeholder="Dose"
                        className="w-20 px-2 py-1 rounded border border-[#E5E7EB] bg-white"
                      />
                      <button
                        type="button"
                        onClick={() => logMar(adm.id)}
                        className="px-3 py-1 rounded bg-[#0F172A] text-white font-semibold cursor-pointer"
                      >
                        Give Dose
                      </button>
                    </div>
                    {adm.marLogs?.[0] && (
                      <p className="text-[11px] font-mono text-[#475569]">
                        Last MAR: {adm.marLogs[0].medicine} ({adm.marLogs[0].dose})
                      </p>
                    )}
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </motion.section>
  );
}
