"use client";

import React, { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { motion } from "framer-motion";
import { Sparkles, Plus, AlertTriangle, Loader2, Activity, Scan, UploadCloud, Mic } from "lucide-react";
import { HospitalNode, calculateTriageMetrics } from "@/lib/db";
import { authFetch } from "@/lib/authFetch";
import { extractScanConvolutionFeatures } from "@/lib/visionCnn";
import { estimatePmjayGap } from "@/lib/pmjayEstimator";
import { isSpeechRecognitionSupported, startVoiceRecognition, type SpeechLangCode } from "@/lib/voiceSpeech";
import ClinicalHuman3D, { type AnatomicalSystem } from "@/components/ClinicalHuman3D";
import { AppealPrefill } from "./PatientAppealTab";

interface AiTriageTabProps {
  hospitals: HospitalNode[];
  onConvertToAppeal: (prefill: AppealPrefill) => void;
}

interface TriageResultState {
  patientName: string;
  disease: string;
  symptomSeverity: number;
  hospitalName: string;
  icdCode: string;
  estimatedCostRange: string;
  suggestedTarget: number;
  urgencyLevel: string;
  icuDays: number;
  recommendedCSR: string;
  esiLevel: 1 | 2 | 3 | 4 | 5;
  recommendedDepartment: string;
  bodySystem: AnatomicalSystem;
  redFlags: string[];
  clinicalSummary: string;
  source: "gemini" | "fallback";
  timestamp: string;
}

export default function AiTriageTab({ hospitals, onConvertToAppeal }: AiTriageTabProps) {
  const [triagePatientName, setTriagePatientName] = useState("");
  const [triageDisease, setTriageDisease] = useState("Acute Lymphoblastic Leukemia");
  const [triageSymptoms, setTriageSymptoms] = useState("");
  const [triageSeverity, setTriageSeverity] = useState<number>(7);
  const [triageHospital, setTriageHospital] = useState("");
  const [isZkAnonymous, setIsZkAnonymous] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [triageError, setTriageError] = useState("");
  const [selectedSystem, setSelectedSystem] = useState<AnatomicalSystem>("all");
  const [triageResult, setTriageResult] = useState<TriageResultState | null>(null);
  const [voiceLang, setVoiceLang] = useState<SpeechLangCode>("en-IN");
  const [isListening, setIsListening] = useState(false);
  const voiceSupported = useSyncExternalStore(
    () => () => {},
    isSpeechRecognitionSupported,
    () => false
  );
  const [voiceError, setVoiceError] = useState("");
  const stopVoiceRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    return () => {
      stopVoiceRef.current?.();
    };
  }, []);
  const [applyPmjayGap, setApplyPmjayGap] = useState(true);
  const [scanType, setScanType] = useState<"chest_xray" | "skin_lesion" | "brain_mri">("chest_xray");
  const [isScanLoading, setIsScanLoading] = useState(false);
  const [scanFileName, setScanFileName] = useState("");
  const [scanError, setScanError] = useState("");
  const [scanResult, setScanResult] = useState<{
    engine: string;
    predictions: { label: string; confidence: number }[];
    finding: string;
  } | null>(null);

  const effectiveHospital = triageHospital || hospitals[0]?.name || "";

  const handleRunScanCnn = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setIsScanLoading(true);
    setScanError("");
    setScanFileName(file.name);
    try {
      const { base64, mimeType, metrics } = await extractScanConvolutionFeatures(file);
      const res = await authFetch("/api/vision-cnn", {
        scanType,
        imageBase64: base64,
        mimeType,
        metrics,
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setScanError(data.error || "CNN pre-screening failed.");
      } else {
        setScanResult({
          engine: data.engine,
          predictions: data.predictions || [],
          finding: data.finding || "",
        });
      }
    } catch {
      setScanError("Could not process medical scan image.");
    } finally {
      setIsScanLoading(false);
    }
  };

  const handleRunTriage = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    setTriageError("");
    const patientLabel = triagePatientName || "Emergency Patient";

    try {
      const res = await authFetch("/api/triage", {
        mode: "triage",
        patientName: patientLabel,
        disease: triageDisease,
        symptoms: triageSymptoms,
        severity: triageSeverity,
        hospitalName: effectiveHospital,
      });

      const data = await res.json().catch(() => ({}));
      if (res.status === 400) {
        setTriageResult(null);
        setTriageError(data.error || "Please enter valid clinical symptoms or leave the field blank.");
        return;
      }

      if (res.ok) {
        const bodySystem: AnatomicalSystem = data.bodySystem || "all";
        setSelectedSystem(bodySystem);
        setTriageResult({
          patientName: patientLabel,
          disease: triageDisease,
          symptomSeverity: triageSeverity,
          hospitalName: effectiveHospital,
          icdCode: data.icd10Code || "ICD-10 General",
          estimatedCostRange: data.estimatedCostRange,
          suggestedTarget: data.suggestedTarget,
          urgencyLevel: data.category || "Moderate",
          icuDays: data.icuDays,
          recommendedCSR: data.recommendedCSR,
          esiLevel: data.esiLevel || 3,
          recommendedDepartment: data.recommendedDepartment || "Emergency & Critical Care",
          bodySystem,
          redFlags: Array.isArray(data.redFlags) ? data.redFlags : [],
          clinicalSummary: data.clinicalSummary || "",
          source: data.source || "fallback",
          timestamp: new Date().toISOString(),
        });
        return;
      }
    } catch {
      // Fall back to local metrics below
    } finally {
      setIsLoading(false);
    }

    const metrics = calculateTriageMetrics(triageDisease, triageSeverity, effectiveHospital);
    setSelectedSystem("all");
    setTriageResult({
      patientName: patientLabel,
      disease: triageDisease,
      symptomSeverity: triageSeverity,
      hospitalName: effectiveHospital,
      ...metrics,
      esiLevel: triageSeverity >= 8 ? 2 : 3,
      recommendedDepartment: "Emergency & Critical Care",
      bodySystem: "all",
      redFlags: ["Clinical evaluation recommended"],
      clinicalSummary: `Severity ${triageSeverity}/10 assessment for ${triageDisease}.`,
      source: "fallback",
      timestamp: new Date().toISOString(),
    });
  };

  return (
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
          <h2 className="text-lg font-bold text-[#0E1C31]">AI Emergency Triage &amp; 3D Organ Mapping</h2>
          <p className="text-xs text-[#6B7280] mt-1">
            Compute ESI Level (1–5), red-flag alerts, ICD-10 coding, and auto-highlight the affected system on the 3D twin.
          </p>
        </div>
        <span className="text-xs font-semibold text-[#0A8571] bg-[#F0FDFA] border border-[#CCFBF1] px-3.5 py-1.5 rounded-full inline-flex items-center gap-1.5">
          <Sparkles className="w-3.5 h-3.5" />
          <span>ESI Clinical AI Active</span>
        </span>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="surface-card p-6 rounded-2xl space-y-5">
          <h3 className="text-xs font-mono font-bold text-[#0E1C31] uppercase tracking-wider border-b border-[#E5E7EB] pb-3">
            Clinical Assessment Intake
          </h3>

          <form onSubmit={handleRunTriage} className="space-y-4">
            <div>
              <label className="text-[11px] font-semibold text-[#4B5563] block mb-1.5">
                Patient Identifier (Optional)
              </label>
              <input
                type="text"
                placeholder="e.g. Aarav Sharma"
                value={triagePatientName}
                onChange={(e) => setTriagePatientName(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-[#E5E7EB] text-xs focus:outline-none focus:ring-2 focus:ring-[#0A8571]"
              />
            </div>

            <div>
              <label className="text-[11px] font-semibold text-[#4B5563] block mb-1.5">Diagnostic Condition</label>
              <select
                value={triageDisease}
                onChange={(e) => setTriageDisease(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-[#E5E7EB] text-xs focus:outline-none focus:ring-2 focus:ring-[#0A8571] bg-white"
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
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-[11px] font-semibold text-[#4B5563]">
                  Symptoms &amp; Vitals (For ESI Classification)
                </label>
                <div className="flex items-center gap-1.5">
                  <select
                    value={voiceLang}
                    onChange={(e) => setVoiceLang(e.target.value as SpeechLangCode)}
                    className="px-2 py-0.5 rounded border border-[#E5E7EB] text-[10px] bg-white"
                  >
                    <option value="en-IN">EN</option>
                    <option value="hi-IN">HI</option>
                    <option value="mr-IN">MR</option>
                  </select>
                  <button
                    type="button"
                    disabled={!voiceSupported}
                    title={
                      !voiceSupported
                        ? "Voice input requires Chrome or Edge"
                        : isListening
                        ? "Stop listening"
                        : "Speak symptoms"
                    }
                    onClick={() => {
                      if (!voiceSupported) return;
                      if (isListening) {
                        stopVoiceRef.current?.();
                        stopVoiceRef.current = null;
                        setIsListening(false);
                        return;
                      }
                      setVoiceError("");
                      setIsListening(true);
                      stopVoiceRef.current = startVoiceRecognition({
                        lang: voiceLang,
                        onResult: (txt) => {
                          setVoiceError("");
                          setTriageSymptoms((prev) => (prev ? `${prev}, ${txt}` : txt));
                        },
                        onEnd: () => {
                          stopVoiceRef.current = null;
                          setIsListening(false);
                        },
                        onError: (reason) => {
                          stopVoiceRef.current = null;
                          setVoiceError(reason);
                          setIsListening(false);
                        },
                      });
                    }}
                    className={`px-2 py-0.5 rounded text-[10px] font-semibold inline-flex items-center gap-1 ${
                      !voiceSupported
                        ? "bg-slate-100 text-slate-400 border border-slate-200 cursor-not-allowed"
                        : isListening
                        ? "bg-rose-600 text-white cursor-pointer"
                        : "bg-[#F0FDFA] text-[#0A8571] border border-[#CCFBF1] cursor-pointer"
                    }`}
                  >
                    <Mic className="w-3 h-3" />
                    <span>{!voiceSupported ? "Type Only" : isListening ? "Stop" : "Speak"}</span>
                  </button>
                </div>
              </div>
              {voiceError && (
                <p className="text-[11px] text-rose-700 bg-rose-50 border border-rose-200 px-2.5 py-1.5 rounded-lg mb-1.5">
                  {voiceError}
                </p>
              )}
              <textarea
                rows={2}
                placeholder="e.g. Crushing chest pain, SpO2 88%, BP 90/60"
                value={triageSymptoms}
                onChange={(e) => setTriageSymptoms(e.target.value)}
                className="w-full px-3.5 py-2 rounded-xl border border-[#E5E7EB] text-xs focus:outline-none focus:ring-2 focus:ring-[#0A8571]"
              />
            </div>

            <div>
              <div className="flex justify-between text-[11px] font-semibold text-[#4B5563] mb-1.5 tabular-nums">
                <span>Symptom Severity</span>
                <span className="text-[#0A8571]">{triageSeverity} / 10</span>
              </div>
              <input
                type="range"
                min={1}
                max={10}
                value={triageSeverity}
                onChange={(e) => setTriageSeverity(Number(e.target.value))}
                className="w-full accent-[#0A8571] cursor-pointer"
              />
            </div>

            <div>
              <label className="text-[11px] font-semibold text-[#4B5563] block mb-1.5">Target Hospital Facility</label>
              {hospitals.length > 0 ? (
                <select
                  value={effectiveHospital}
                  onChange={(e) => setTriageHospital(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#E5E7EB] text-xs focus:outline-none focus:ring-2 focus:ring-[#0A8571] bg-white"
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
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#E5E7EB] text-xs focus:outline-none focus:ring-2 focus:ring-[#0A8571]"
                />
              )}
            </div>

            <label className="flex items-center justify-between p-3 bg-[#FAF9F6] rounded-xl border border-[#E5E7EB] cursor-pointer">
              <span className="text-xs font-medium text-[#0E1C31]">Zero-Knowledge Privacy Mask</span>
              <input
                type="checkbox"
                checked={isZkAnonymous}
                onChange={(e) => setIsZkAnonymous(e.target.checked)}
                className="w-4 h-4 accent-[#0A8571] rounded cursor-pointer"
              />
            </label>

            {triageError && (
              <p className="text-xs text-rose-700 bg-rose-50 border border-rose-200 px-3 py-2 rounded-xl">
                {triageError}
              </p>
            )}

            <button
              type="submit"
              disabled={isLoading}
              className="w-full py-3 bg-[#0A8571] hover:bg-[#076B5B] disabled:opacity-60 text-white rounded-xl text-xs font-semibold shadow-sm transition-colors cursor-pointer flex items-center justify-center gap-2"
            >
              {isLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
              <span>{isLoading ? "Running ESI Classification..." : "Run AI Triage Assessment"}</span>
            </button>
          </form>
        </div>

        <div className="lg:col-span-2 space-y-6">
          {triageResult && (
            <div className="surface-card p-6 rounded-2xl space-y-5">
              <div className="flex flex-wrap justify-between items-start gap-3 border-b border-[#E5E7EB] pb-4">
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="px-2.5 py-1 bg-[#F0FDFA] border border-[#CCFBF1] text-[#0A8571] text-[11px] font-mono font-semibold rounded-md">
                      {triageResult.icdCode}
                    </span>
                    <span className="px-2.5 py-1 bg-[#0E1C31] text-white text-[11px] font-mono font-semibold rounded-md">
                      ESI Level {triageResult.esiLevel}
                    </span>
                    <span className="px-2.5 py-1 bg-[#F1F5F9] text-[#334155] text-[11px] font-medium rounded-md inline-flex items-center gap-1">
                      <Activity className="w-3 h-3 text-[#0A8571]" />
                      {triageResult.recommendedDepartment}
                    </span>
                    <span
                      className={`px-2.5 py-1 text-[10px] font-mono font-semibold rounded-md border ${
                        triageResult.source === "gemini"
                          ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                          : "bg-amber-50 text-amber-800 border-amber-200"
                      }`}
                    >
                      {triageResult.source === "gemini" ? "Live Gemini AI" : "Baseline Estimate (Fallback)"}
                    </span>
                  </div>
                  <h3 className="text-lg font-bold text-[#0E1C31] mt-2">
                    {isZkAnonymous
                      ? `ZK-Verified Patient (#${
                          (((triageResult.patientName || "Anon")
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
                  className={`px-3 py-1 rounded-full text-xs font-semibold ${
                    triageResult.urgencyLevel === "Critical"
                      ? "bg-rose-50 text-rose-700 border border-rose-200"
                      : "bg-amber-50 text-amber-700 border border-amber-200"
                  }`}
                >
                  {triageResult.urgencyLevel} Urgency
                </span>
              </div>

              {triageResult.redFlags.length > 0 && (
                <div className="bg-rose-50/70 border border-rose-200 rounded-xl p-3.5 space-y-1.5">
                  <div className="text-[11px] font-mono font-semibold uppercase text-rose-800 flex items-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5" />
                    <span>Clinical Red Flags</span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {triageResult.redFlags.map((flag, idx) => (
                      <span key={idx} className="text-[11px] bg-white border border-rose-200 text-rose-900 px-2.5 py-0.5 rounded-full">
                        {flag}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="p-4 bg-[#FAF9F6] rounded-xl border border-[#E5E7EB] space-y-1">
                  <span className="text-[10px] font-mono text-[#6B7280] uppercase">Estimated Expense</span>
                  <p className="text-sm font-bold text-[#0A8571] tabular-nums">{triageResult.estimatedCostRange}</p>
                </div>

                <div className="p-4 bg-[#FAF9F6] rounded-xl border border-[#E5E7EB] space-y-1">
                  <span className="text-[10px] font-mono text-[#6B7280] uppercase">Projected ICU Stay</span>
                  <p className="text-sm font-bold text-[#0E1C31] tabular-nums">{triageResult.icuDays} Days ICU Ward</p>
                </div>

                <div className="p-4 bg-[#FAF9F6] rounded-xl border border-[#E5E7EB] space-y-1">
                  <span className="text-[10px] font-mono text-[#6B7280] uppercase">Matched CSR Pool</span>
                  <p className="text-xs font-semibold text-[#0FA38A]">{triageResult.recommendedCSR}</p>
                </div>
              </div>

              <div
                className={`p-4 rounded-xl border space-y-1.5 ${
                  triageResult.source === "gemini"
                    ? "bg-[#F0FDFA] border-[#CCFBF1]"
                    : "bg-amber-50/70 border-amber-200"
                }`}
              >
                <h4
                  className={`text-xs font-semibold uppercase font-mono ${
                    triageResult.source === "gemini" ? "text-[#0A8571]" : "text-amber-800"
                  }`}
                >
                  {triageResult.source === "gemini"
                    ? "AI Clinical Triage Summary (Verify With Clinician)"
                    : "Baseline Guideline Estimate (AI Unavailable — Fallback)"}
                </h4>
                <p className="text-xs text-[#0E1C31] leading-relaxed">
                  {triageResult.clinicalSummary} Recommended target: ₹{triageResult.suggestedTarget.toLocaleString()} (3-tranche 30/40/30 escrow).
                </p>
              </div>

              {(() => {
                const pmjay = estimatePmjayGap({
                  totalEstimatedInr: triageResult.suggestedTarget,
                  icd10Code: triageResult.icdCode,
                  disease: triageResult.disease,
                  eligibleForPmjay: applyPmjayGap,
                });
                return (
                  <div className="p-4 bg-[#FAF9F6] rounded-xl border border-[#E5E7EB] space-y-2 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-mono font-bold text-[#0A8571] uppercase text-[11px]">
                        PM-JAY / Govt Scheme Gap-Funding Estimator
                      </span>
                      <label className="inline-flex items-center gap-1.5 cursor-pointer font-semibold">
                        <input
                          type="checkbox"
                          checked={applyPmjayGap}
                          onChange={(e) => setApplyPmjayGap(e.target.checked)}
                        />
                        Apply Scheme Cover
                      </label>
                    </div>
                    <div className="grid grid-cols-3 gap-2 font-mono">
                      <div>Total: ₹{pmjay.totalEstimatedInr.toLocaleString()}</div>
                      <div className="text-[#0FA38A]">Govt Cover: -₹{pmjay.govtCoverInr.toLocaleString()}</div>
                      <div className="font-bold text-[#0E1C31]">Net Gap: ₹{pmjay.netCrowdfundingGapInr.toLocaleString()}</div>
                    </div>
                    <p className="text-[11px] text-[#6B7280]">{pmjay.schemeName} — {pmjay.notes}</p>
                  </div>
                );
              })()}

              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => {
                    const pmjay = estimatePmjayGap({
                      totalEstimatedInr: triageResult.suggestedTarget,
                      icd10Code: triageResult.icdCode,
                      disease: triageResult.disease,
                      eligibleForPmjay: applyPmjayGap,
                    });
                    onConvertToAppeal({
                      patientName: isZkAnonymous
                        ? `ZK-Verified Patient (#${Math.floor(1000 + Math.random() * 9000)})`
                        : triageResult.patientName,
                      title: `Urgent Medical Treatment & Surgery for ${triageResult.disease}`,
                      disease: triageResult.disease,
                      hospitalName: triageResult.hospitalName,
                      targetAmount: pmjay.netCrowdfundingGapInr > 0 ? pmjay.netCrowdfundingGapInr : triageResult.suggestedTarget,
                    });
                  }}
                  className="px-5 py-2.5 bg-[#0A8571] hover:bg-[#076B5B] text-white font-semibold text-xs rounded-xl shadow-sm transition-colors cursor-pointer inline-flex items-center gap-2"
                >
                  <Plus className="w-4 h-4" />
                  <span>Convert to Crowdfunding Appeal</span>
                </button>
              </div>
            </div>
          )}

          {/* Synced 3D Anatomical Twin */}
          <ClinicalHuman3D
            patientName={triageResult?.patientName || "Awaiting Triage"}
            disease={triageResult?.disease || triageDisease}
            hospitalName={triageResult?.hospitalName || effectiveHospital || "CareProof Network"}
            activeSystem={selectedSystem}
            onSystemChange={setSelectedSystem}
          />

          {/* CNN Medical Scan Pre-Screening */}
          <div className="surface-card p-6 rounded-2xl space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-[#0E1C31] flex items-center gap-2">
                  <Scan className="w-4 h-4 text-[#0A8571]" />
                  <span>CNN Medical Scan Pre-Screening</span>
                </h3>
                <p className="text-xs text-[#6B7280] mt-0.5">
                  Upload a Chest X-Ray, Skin Lesion photo, or Brain MRI slice for pre-screening confidence scores before doctor review.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <select
                  value={scanType}
                  onChange={(e) => setScanType(e.target.value as "chest_xray" | "skin_lesion" | "brain_mri")}
                  className="px-3 py-2 bg-[#FAF9F6] border border-[#E5E7EB] rounded-xl text-xs font-medium text-[#0E1C31] outline-none"
                >
                  <option value="chest_xray">Chest X-Ray</option>
                  <option value="skin_lesion">Skin Lesion</option>
                  <option value="brain_mri">Brain MRI</option>
                </select>
                <label className="px-4 py-2 bg-[#0A8571] hover:bg-[#076B5B] text-white rounded-xl text-xs font-semibold inline-flex items-center gap-2 cursor-pointer transition-colors shrink-0">
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleRunScanCnn}
                    disabled={isScanLoading}
                    className="hidden"
                  />
                  {isScanLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <UploadCloud className="w-3.5 h-3.5" />}
                  <span>{isScanLoading ? "Screening..." : "Upload Scan"}</span>
                </label>
              </div>
            </div>

            {scanError && (
              <p className="text-xs text-rose-700 bg-rose-50 border border-rose-200 px-3 py-2 rounded-xl">
                {scanError}
              </p>
            )}

            {scanResult && (
              <div className="bg-[#FAF9F6] border border-[#E5E7EB] rounded-xl p-4 space-y-3">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span className="text-xs font-semibold text-[#0E1C31]">
                    Scan: {scanFileName || "Uploaded image"}
                  </span>
                  <span className="px-2.5 py-0.5 bg-[#F0FDFA] border border-[#CCFBF1] text-[#0A8571] text-[10px] font-mono font-semibold rounded-full">
                    {scanResult.engine}
                  </span>
                </div>

                <div className="space-y-2">
                  {scanResult.predictions.map((pred, idx) => (
                    <div key={idx} className="space-y-1">
                      <div className="flex justify-between text-xs">
                        <span className="font-medium text-[#0E1C31]">{pred.label}</span>
                        <span className="font-mono font-semibold text-[#0A8571]">{pred.confidence}%</span>
                      </div>
                      <div className="w-full h-2 bg-[#E5E7EB] rounded-full overflow-hidden">
                        <div
                          className="h-full bg-[#0A8571] rounded-full transition-all"
                          style={{ width: `${Math.min(100, Math.max(0, pred.confidence))}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>

                {scanResult.finding && (
                  <p className="text-xs text-[#475569] leading-relaxed border-t border-[#E5E7EB] pt-2.5">
                    {scanResult.finding}
                  </p>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </motion.section>
  );
}
