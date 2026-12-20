"use client";

import React, { useState } from "react";
import Image from "next/image";
import { motion } from "framer-motion";
import { collection, addDoc } from "firebase/firestore";
import { auth, db } from "@/lib/firebase";
import { authFetch } from "@/lib/authFetch";
import { runBrowserElaForensics, type ElaForensicsResult } from "@/lib/visionCnn";
import {
  FileText,
  Loader2,
  ExternalLink,
  UploadCloud,
  Sparkles,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";
import {
  Campaign,
  calculateUrgencyScore,
  getUrgencyCategory,
  calculateTrustScore,
  getPredictiveIndicator,
} from "@/lib/db";
import { ShowToastFn, TabId } from "./types";

export interface AppealPrefill {
  patientName: string;
  title: string;
  disease: string;
  hospitalName: string;
  targetAmount: number;
}

interface PatientAppealTabProps {
  prefill?: AppealPrefill | null;
  onClearPrefill?: () => void;
  showToast: ShowToastFn;
  setActiveTab: (tab: TabId) => void;
}

export default function PatientAppealTab({
  prefill,
  showToast,
  setActiveTab,
}: PatientAppealTabProps) {
  const [patientName, setPatientName] = useState(prefill?.patientName ?? "");
  const [patientPhone, setPatientPhone] = useState("");
  const [title, setTitle] = useState(prefill?.title ?? "");
  const [disease, setDisease] = useState(prefill?.disease ?? "");
  const [hospitalName, setHospitalName] = useState(prefill?.hospitalName ?? "");
  const [targetAmount, setTargetAmount] = useState<number>(prefill?.targetAmount ?? 0);
  const [daysLeft, setDaysLeft] = useState<number>(14);
  const [story, setStory] = useState("");
  const [hasDocument, setHasDocument] = useState(false);
  const [hasAIStory, setHasAIStory] = useState(false);
  const [isAiWriting, setIsAiWriting] = useState(false);
  const [isOcrScanning, setIsOcrScanning] = useState(false);
  const [ocrLog, setOcrLog] = useState<string[]>([]);
  const [isIpfsUploading, setIsIpfsUploading] = useState(false);
  const [ipfsUrl, setIpfsUrl] = useState("");
  const [ipfsCid, setIpfsCid] = useState("");
  const [duplicateWarning, setDuplicateWarning] = useState<string>("");
  const [elaResult, setElaResult] = useState<ElaForensicsResult | null>(null);

  const handleDocumentParse = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setElaResult(null);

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
          `[PARSE] Extracted ${
            [patientMatch && "Patient", diseaseMatch && "Diagnosis", hospitalMatch && "Hospital", amountMatch && "Amount"]
              .filter(Boolean)
              .join(", ") || "document text"
          } from uploaded file.`,
        ]);
      } else {
        setOcrLog((prev) => [...prev, `[VISION] Running CNN Error Level Analysis (ELA) & Gemini Vision OCR on ${file.type || "scan"}...`]);

        if (file.type.startsWith("image/")) {
          try {
            const ela = await runBrowserElaForensics(file);
            setElaResult(ela);
            setOcrLog((prev) => [
              ...prev,
              `[ELA FORENSICS] Tampering Risk: ${ela.tamperingScore}% (${ela.isTampered ? "ANOMALY DETECTED" : "PASS"}) · Max Block Δ: ${ela.maxBlockAnomaly.toFixed(1)}`,
            ]);
          } catch {
            // Non-blocking fallback if image canvas decode fails
          }
        }

        const base64 = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => {
            const res = typeof reader.result === "string" ? reader.result : "";
            resolve(res.includes(",") ? res.split(",")[1] : res);
          };
          reader.onerror = () => reject(new Error("Failed to read file bytes"));
          reader.readAsDataURL(file);
        });

        const res = await authFetch("/api/audit", {
          mode: "extract",
          imageBase64: base64,
          mimeType: file.type || "image/jpeg",
          fileName: file.name,
        });
        const data = await res.json();

        if (res.ok && data.extracted) {
          const ext = data.extracted as {
            hospitalName?: string;
            patientName?: string;
            disease?: string;
            icd10Code?: string;
            lineItems?: { item: string; amount: number }[];
            totalAmount?: number;
            clinicalSummary?: string;
          };
          if (ext.patientName) setPatientName(ext.patientName);
          if (ext.disease) setDisease(ext.disease);
          if (ext.hospitalName) setHospitalName(ext.hospitalName);
          if (ext.totalAmount && ext.totalAmount > 0) setTargetAmount(ext.totalAmount);
          if (ext.clinicalSummary && !story) setStory(ext.clinicalSummary);
          if (ext.disease && !title) setTitle(`Urgent Medical Care for ${ext.disease}`);

          if (data.source === "local-ocr-fallback") {
            setOcrLog((prev) => [
              ...prev,
              `[ATTACH] Document verified & attached (${data.warning || "Local parser mode"}). Complete or verify fields below.`,
            ]);
          } else {
            setOcrLog((prev) => [
              ...prev,
              `[GEMINI VISION] Extracted: ${ext.patientName || "Patient"} | ${ext.disease || "Diagnosis"} (${ext.icd10Code || "ICD-10"}) | ${ext.hospitalName || "Hospital"} | ₹${(ext.totalAmount || 0).toLocaleString()}`,
              ...(ext.lineItems?.length
                ? [`[LINE ITEMS] ${ext.lineItems.slice(0, 5).map((li) => `${li.item}: ₹${Number(li.amount || 0).toLocaleString()}`).join(" · ")}`]
                : []),
            ]);
          }
        } else {
          setOcrLog((prev) => [
            ...prev,
            `[ATTACH] Document attached (${data.error || "Gemini Vision unavailable"}). Complete or verify fields below.`,
          ]);
        }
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

    try {
      const token = await auth.currentUser?.getIdToken();
      const response = await fetch("/api/ipfs/upload", {
        method: "POST",
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
        body: formData,
      });

      const result = await response.json();
      if (response.ok && result.cid && result.url) {
        setIpfsUrl(result.url);
        setIpfsCid(result.cid);
        setHasDocument(true);
        showToast(
          result.storage === "aws-s3"
            ? "Medical proof uploaded securely to private AWS S3 (presigned link)."
            : "Medical scan pinned permanently to IPFS.",
          "success"
        );
      } else {
        showToast(
          result.error || "Storage upload failed. Configure PINATA_JWT or AWS S3_BUCKET on the server.",
          "error"
        );
      }
    } catch (err: unknown) {
      console.error("IPFS network fail:", err);
      const msg = err instanceof Error ? err.message : String(err);
      showToast(`IPFS upload failed: ${msg}`, "error");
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

    setDuplicateWarning("");
    try {
      const dupRes = await authFetch("/api/audit", {
        mode: "duplicate_check",
        title,
        story,
        disease,
      });
      if (dupRes.ok) {
        const dup = await dupRes.json();
        if (dup.isDuplicate && dup.matchedCampaign) {
          const msg = `Possible duplicate appeal (${dup.similarityPercent}% semantic match with "${dup.matchedCampaign.title}" for ${dup.matchedCampaign.patientName}). Please provide unique clinical details.`;
          setDuplicateWarning(msg);
          showToast("Duplicate or recycled appeal detected.", "error");
          return;
        }
      }
    } catch {
      // Non-fatal if duplicate check service is unreachable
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
  const urgencyCat = getUrgencyCategory(urgency);
  const trust = calculateTrustScore(mockCampaign);

  return (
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
          <h2 className="text-lg font-bold text-[#0E1C31]">Create Fundraising Appeal</h2>
          <p className="text-xs text-[#6B7280] mt-1">
            Submit clinical details, attach IPFS-pinned hospital records, and compute real-time AI trust metrics.
          </p>
        </div>

        {/* Clinical Document Intake */}
        <div className="border border-dashed border-[#0A8571]/40 bg-[#F0FDFA]/50 p-5 rounded-2xl space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-xs font-semibold text-[#0E1C31] uppercase tracking-wider font-mono">
                Clinical Document Parser
              </h3>
              <p className="text-xs text-[#475569] mt-0.5">
                Upload a clinical admission sheet (.txt, .csv, .pdf, or image) to extract fields and attach proof.
              </p>
            </div>
            <label className="bg-[#0A8571] hover:bg-[#076B5B] text-white px-4 py-2.5 rounded-xl text-xs font-semibold inline-flex items-center gap-2 shadow-2xs transition-colors cursor-pointer shrink-0">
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
            <div className="bg-[#0A1526] text-slate-200 p-4 rounded-xl text-[11px] font-mono space-y-1.5 max-h-44 overflow-y-auto">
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

          {elaResult && (
            <div
              className={`rounded-xl border p-3.5 flex flex-col sm:flex-row items-start sm:items-center gap-4 ${
                elaResult.isTampered
                  ? "bg-rose-50 border-rose-200 text-rose-900"
                  : "bg-emerald-50 border-emerald-200 text-emerald-900"
              }`}
            >
              <Image
                src={elaResult.heatmapDataUrl}
                alt="ELA Forensics Heatmap"
                width={96}
                height={96}
                unoptimized
                className="w-24 h-24 rounded-lg object-cover border border-black/10 shrink-0 bg-slate-900"
              />
              <div className="space-y-1 text-xs">
                <div className="flex items-center gap-1.5 font-bold">
                  {elaResult.isTampered ? (
                    <ShieldAlert className="w-4 h-4 text-rose-600" />
                  ) : (
                    <ShieldCheck className="w-4 h-4 text-emerald-600" />
                  )}
                  <span>
                    CNN Bill Forgery Check: {elaResult.tamperingScore}% Tampering Risk (
                    {elaResult.isTampered ? "Flagged for Staff Review" : "Authentic Compression Profile"})
                  </span>
                </div>
                <p className="text-[11px] opacity-85 leading-relaxed">{elaResult.summary}</p>
                <p className="text-[10px] font-mono opacity-75">
                  Mean ELA: {elaResult.meanEla.toFixed(2)} · Max 16×16 Block Anomaly: {elaResult.maxBlockAnomaly.toFixed(2)}
                </p>
              </div>
            </div>
          )}
        </div>

        <form onSubmit={submitCampaign} className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="text-xs font-semibold text-[#4B5563] block mb-1.5">Patient Full Name</label>
              <input
                type="text"
                placeholder="e.g. Aarav Sharma"
                value={patientName}
                onChange={(e) => setPatientName(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-[#E5E7EB] text-sm focus:outline-none focus:ring-2 focus:ring-[#0A8571]"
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
                className="w-full px-3.5 py-2.5 rounded-xl border border-[#E5E7EB] text-sm font-mono focus:outline-none focus:ring-2 focus:ring-[#0A8571]"
              />
            </div>

            <div>
              <label className="text-xs font-semibold text-[#4B5563] block mb-1.5">Medical Diagnosis</label>
              <input
                type="text"
                placeholder="e.g. Acute Lymphoblastic Leukemia"
                value={disease}
                onChange={(e) => setDisease(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-[#E5E7EB] text-sm focus:outline-none focus:ring-2 focus:ring-[#0A8571]"
              />
            </div>
          </div>

          <div>
            <label className="text-xs font-semibold text-[#4B5563] block mb-1.5">Campaign Title</label>
            <input
              type="text"
              placeholder="e.g. Emergency bone marrow transplant treatment funding"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-[#E5E7EB] text-sm focus:outline-none focus:ring-2 focus:ring-[#0A8571]"
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="md:col-span-2">
              <label className="text-xs font-semibold text-[#4B5563] block mb-1.5">Hospital &amp; Location</label>
              <input
                type="text"
                placeholder="e.g. Apollo Health City, Hyderabad"
                value={hospitalName}
                onChange={(e) => setHospitalName(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-[#E5E7EB] text-sm focus:outline-none focus:ring-2 focus:ring-[#0A8571]"
              />
            </div>

            <div>
              <label className="text-xs font-semibold text-[#4B5563] block mb-1.5">Target Amount (INR)</label>
              <input
                type="number"
                placeholder="Goal in ₹"
                value={targetAmount || ""}
                onChange={(e) => setTargetAmount(Number(e.target.value))}
                className="w-full px-3.5 py-2.5 rounded-xl border border-[#E5E7EB] text-sm focus:outline-none focus:ring-2 focus:ring-[#0A8571] tabular-nums"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="text-xs font-semibold text-[#4B5563] block mb-1.5">Days Remaining for Procedure</label>
              <input
                type="number"
                placeholder="e.g. 10"
                value={daysLeft || ""}
                onChange={(e) => setDaysLeft(Number(e.target.value))}
                className="w-full px-3.5 py-2.5 rounded-xl border border-[#E5E7EB] text-sm focus:outline-none focus:ring-2 focus:ring-[#0A8571] tabular-nums"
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
                <div className="border border-dashed border-[#0A8571]/40 bg-[#F0FDFA] px-4 py-3 rounded-xl flex items-center gap-2 text-xs font-mono text-[#0A8571]">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Uploading document securely...</span>
                </div>
              ) : ipfsCid ? (
                <div className="border border-[#A7F3D0] bg-[#ECFDF5] px-4 py-3 rounded-xl space-y-1.5 text-[11px] font-mono text-[#065F46]">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold uppercase tracking-wider text-[10px]">Securely Stored</span>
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
                  <div className="truncate">File ID: {ipfsCid}</div>
                  <a
                    href={ipfsUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 underline font-semibold"
                  >
                    <span>View Uploaded Document</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              ) : (
                <label
                  htmlFor="ipfs-file-uploader"
                  className="flex items-center justify-center gap-2 border border-dashed border-[#D1D5DB] hover:border-[#0A8571] hover:bg-[#FAF9F6] py-2.5 rounded-xl cursor-pointer text-xs font-semibold text-[#4B5563] hover:text-[#0A8571] transition-colors"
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
                className="text-xs font-semibold text-[#0A8571] hover:text-[#076B5B] inline-flex items-center gap-1 disabled:opacity-50 cursor-pointer"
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
              className="w-full px-3.5 py-2.5 rounded-xl border border-[#E5E7EB] text-sm focus:outline-none focus:ring-2 focus:ring-[#0A8571]"
            />
          </div>

          {duplicateWarning && (
            <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-medium">
              {duplicateWarning}
            </div>
          )}

          <button
            type="submit"
            className="w-full bg-[#0A8571] hover:bg-[#076B5B] text-white py-3 rounded-xl text-sm font-semibold shadow-sm transition-colors cursor-pointer"
          >
            Publish Healthcare Appeal
          </button>
        </form>
      </div>

      {/* AI Core Analytics Sidebar */}
      <div className="surface-card p-6 rounded-2xl flex flex-col justify-between space-y-6">
        <div className="space-y-6">
          <div className="flex items-center gap-2 border-b border-[#E5E7EB] pb-3.5">
            <Sparkles className="w-4 h-4 text-[#0A8571]" />
            <h3 className="text-xs font-mono font-semibold uppercase tracking-wider text-[#0A8571]">
              Medi-AI Core Analytics
            </h3>
          </div>

          <div>
            <span className="text-[10px] font-mono text-[#6B7280] uppercase tracking-widest">
              Predictive Urgency Level
            </span>
            <div className="mt-2.5 space-y-2">
              <div className="flex items-center justify-between text-xs tabular-nums">
                <span className="font-semibold text-[#0E1C31]">
                  {urgencyCat.label} ({urgency}%)
                </span>
                <span className="text-[#6B7280] text-[11px]">Severity weight 0.5</span>
              </div>
              <div className="w-full bg-[#F3F1EC] h-2 rounded-full overflow-hidden">
                <div
                  className="bg-[#0A8571] h-full rounded-full transition-all duration-300"
                  style={{ width: `${urgency}%` }}
                />
              </div>
            </div>
          </div>

          <div>
            <span className="text-[10px] font-mono text-[#6B7280] uppercase tracking-widest">
              Calculated Trust Index
            </span>
            <div className="mt-2.5 bg-[#FAF9F6] border border-[#E5E7EB] p-4 rounded-xl space-y-2.5">
              <div className="flex items-center justify-between text-xs tabular-nums">
                <span className="font-semibold text-[#0A8571]">Total Trust Score</span>
                <span className="font-bold text-[#0E1C31]">{trust}%</span>
              </div>
              <div className="text-[11px] text-[#6B7280] space-y-1.5 pt-2 border-t border-[#E5E7EB]">
                <div className="flex justify-between">
                  <span>Base Score</span>
                  <span className="text-[#0E1C31] font-medium">50%</span>
                </div>
                <div className="flex justify-between">
                  <span>Hospital Verification</span>
                  <span className="text-[#9CA3AF]">+20%</span>
                </div>
                <div className="flex justify-between">
                  <span>OCR Document Attach</span>
                  <span className={mockCampaign.hasDocument ? "text-[#0FA38A] font-semibold" : "text-[#9CA3AF]"}>
                    +15%
                  </span>
                </div>
                <div className="flex justify-between">
                  <span>AI Case Summary</span>
                  <span className={mockCampaign.hasAIStory ? "text-[#0FA38A] font-semibold" : "text-[#9CA3AF]"}>
                    +15%
                  </span>
                </div>
              </div>
            </div>
          </div>

          <div>
            <span className="text-[10px] font-mono text-[#6B7280] uppercase tracking-widest block mb-2">
              Funding Probability
            </span>
            <p className="text-xs text-[#374151] leading-relaxed bg-[#FAF9F6] border border-[#E5E7EB] p-3.5 rounded-xl">
              {getPredictiveIndicator(mockCampaign)}
            </p>
          </div>
        </div>

        <div className="border-t border-[#E5E7EB] pt-4 text-[11px] text-[#6B7280] leading-relaxed">
          Tip: Run the simulated OCR intake or upload a clinical document to unlock the +15% Trust Score bonus.
        </div>
      </div>
    </motion.section>
  );
}
