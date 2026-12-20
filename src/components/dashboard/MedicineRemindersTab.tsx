"use client";

import React, { useState, useEffect, useRef } from "react";
import { motion } from "framer-motion";
import {
  Pill,
  Bell,
  Clock,
  CheckCircle2,
  Trash2,
  Plus,
  UploadCloud,
  Loader2,
  Send,
  Languages,
  TrendingDown,
  Sparkles,
  Volume2,
} from "lucide-react";
import { auth } from "@/lib/firebase";
import { authFetch } from "@/lib/authFetch";
import { speakText } from "@/lib/voiceSpeech";
import type { MedicineScheduleItem } from "@/app/api/medicines/route";
import type { LstmAdherenceResult } from "@/lib/sequenceModel";
import { ShowToastFn } from "./types";

interface MedicineRemindersTabProps {
  showToast: ShowToastFn;
}

export default function MedicineRemindersTab({ showToast }: MedicineRemindersTabProps) {
  const [items, setItems] = useState<MedicineScheduleItem[]>([]);
  const [medicineName, setMedicineName] = useState("");
  const [dosage, setDosage] = useState("1 tablet (500mg)");
  const [scheduledTime, setScheduledTime] = useState("08:30");
  const [mealTiming, setMealTiming] = useState("After Breakfast");
  const [notes, setNotes] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [isScanningRx, setIsScanningRx] = useState(false);
  const [notifPermission, setNotifPermission] = useState<string>(
    typeof window !== "undefined" && "Notification" in window ? Notification.permission : "unsupported"
  );
  const [dueAlert, setDueAlert] = useState<MedicineScheduleItem | null>(null);
  const [preferredLanguage, setPreferredLanguage] = useState("Hindi");
  const [jargonInput, setJargonInput] = useState("");
  const [jargonResult, setJargonResult] = useState<{
    plainExplanation: string;
    jargonExplained: { term: string; simpleMeaning: string }[];
  } | null>(null);
  const [translatingId, setTranslatingId] = useState<string | null>(null);
  const [adherenceForecast, setAdherenceForecast] = useState<LstmAdherenceResult | null>(null);
  const [isForecasting, setIsForecasting] = useState(false);
  const notifiedIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const token = await auth.currentUser?.getIdToken();
        if (!token || !active) return;
        const res = await fetch("/api/medicines", {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!res.ok || !active) return;
        const data = await res.json();
        if (active && Array.isArray(data.items)) setItems(data.items);
        if (active && data.adherenceForecast) setAdherenceForecast(data.adherenceForecast);
      } catch {
        // Ignore silent load errors
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  // Live 15-second scheduler: checks if any medicine matches current HH:MM
  useEffect(() => {
    const checkDue = () => {
      const now = new Date();
      const hh = String(now.getHours()).padStart(2, "0");
      const mm = String(now.getMinutes()).padStart(2, "0");
      const currentHHMM = `${hh}:${mm}`;
      const todayStr = now.toISOString().slice(0, 10);

      for (const item of items) {
        const key = `${item.id}-${todayStr}`;
        if (
          !item.takenToday &&
          item.scheduledTime === currentHHMM &&
          item.lastNotifiedDate !== todayStr &&
          !notifiedIdsRef.current.has(key)
        ) {
          notifiedIdsRef.current.add(key);
          setDueAlert(item);
          showToast(`Medicine Reminder: Take ${item.medicineName} (${item.dosage}) — ${item.mealTiming}`, "info");

          if (typeof window !== "undefined" && "Notification" in window && Notification.permission === "granted") {
            new Notification(`CareProof Medicine Reminder: ${item.medicineName}`, {
              body: `Time for ${item.dosage} (${item.mealTiming}) at ${item.scheduledTime}`,
            });
          }

          authFetch("/api/medicines", { action: "send_reminder", id: item.id }).catch(() => null);
        }
      }
    };

    checkDue();
    const timer = setInterval(checkDue, 15000);
    return () => clearInterval(timer);
  }, [items, showToast]);

  const requestBrowserNotifications = async () => {
    if (typeof window === "undefined" || !("Notification" in window)) {
      showToast("Browser notifications not supported; email + in-app alerts remain active.", "info");
      return;
    }
    const perm = await Notification.requestPermission();
    setNotifPermission(perm);
    showToast(
      perm === "granted" ? "Browser medicine alerts enabled!" : "Browser notifications blocked; using email & in-app alerts.",
      perm === "granted" ? "success" : "info"
    );
  };

  const handleAddMedicine = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!medicineName.trim()) {
      showToast("Enter a medicine name.", "error");
      return;
    }
    setIsSaving(true);
    try {
      const res = await authFetch("/api/medicines", {
        action: "add",
        medicineName,
        dosage,
        scheduledTime,
        mealTiming,
        notes,
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || "Could not save schedule.", "error");
        return;
      }
      setItems((prev) => [...prev, data.item].sort((a, b) => a.scheduledTime.localeCompare(b.scheduledTime)));
      setMedicineName("");
      setNotes("");
      showToast("Medicine reminder scheduled!", "success");
    } finally {
      setIsSaving(false);
    }
  };

  const handlePrescriptionUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setIsScanningRx(true);
    try {
      const base64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
          const r = typeof reader.result === "string" ? reader.result : "";
          resolve(r.includes(",") ? r.split(",")[1] : r);
        };
        reader.onerror = () => reject(new Error("Read error"));
        reader.readAsDataURL(file);
      });

      const res = await authFetch("/api/medicines", {
        action: "parse_prescription",
        imageBase64: base64,
        mimeType: file.type || "image/jpeg",
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || "Could not parse prescription.", "error");
        return;
      }
      if (Array.isArray(data.items) && data.items.length > 0) {
        setItems((prev) => [...prev, ...data.items].sort((a, b) => a.scheduledTime.localeCompare(b.scheduledTime)));
        showToast(`Extracted ${data.items.length} medicine(s) from prescription!`, "success");
      } else {
        showToast("No medicines detected in prescription image.", "info");
      }
    } finally {
      setIsScanningRx(false);
    }
  };

  const toggleTaken = async (id: string) => {
    const res = await authFetch("/api/medicines", { action: "mark_taken", id });
    const data = await res.json();
    if (res.ok) {
      setItems((prev) => prev.map((it) => (it.id === id ? { ...it, takenToday: Boolean(data.takenToday) } : it)));
      if (dueAlert?.id === id && data.takenToday) setDueAlert(null);
    }
  };

  const deleteItem = async (id: string) => {
    const res = await authFetch("/api/medicines", { action: "delete", id });
    if (res.ok) {
      setItems((prev) => prev.filter((it) => it.id !== id));
      showToast("Schedule removed.", "info");
    }
  };

  const translateMedicalText = async (text: string, scheduleId?: string) => {
    if (!text.trim()) {
      showToast("Enter medical terms or prescription notes to translate.", "error");
      return;
    }
    setTranslatingId(scheduleId || "jargon");
    try {
      const res = await authFetch("/api/medicines", {
        action: "translate",
        text,
        language: preferredLanguage,
        id: scheduleId,
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || "Translation failed.", "error");
        return;
      }
      if (scheduleId) {
        setItems((prev) =>
          prev.map((it) =>
            it.id === scheduleId
              ? { ...it, plainExplanation: data.plainExplanation, preferredLanguage }
              : it
          )
        );
        showToast(`Translated to simple ${preferredLanguage}!`, "success");
      } else {
        setJargonResult({
          plainExplanation: data.plainExplanation,
          jargonExplained: Array.isArray(data.jargonExplained) ? data.jargonExplained : [],
        });
      }
    } finally {
      setTranslatingId(null);
    }
  };

  const triggerTestReminder = async (item: MedicineScheduleItem) => {
    setDueAlert(item);
    if (typeof window !== "undefined" && "Notification" in window && Notification.permission === "granted") {
      new Notification(`CareProof Medicine Reminder: ${item.medicineName}`, {
        body: `Time for ${item.dosage} (${item.mealTiming})`,
      });
    }
    const res = await authFetch("/api/medicines", { action: "send_reminder", id: item.id });
    const data = await res.json();
    if (res.ok) {
      showToast(
        data.emailStatus === "sent"
          ? `Reminder email & alert sent for ${item.medicineName}!`
          : `In-app reminder triggered for ${item.medicineName}!`,
        "success"
      );
    }
  };

  const runAdherenceForecast = async (triggerEarlyNudge: boolean) => {
    setIsForecasting(true);
    try {
      const res = await authFetch("/api/medicines", {
        action: "forecast_adherence",
        triggerEarlyNudge,
      });
      const data = await res.json();
      if (res.ok && data.adherenceForecast) {
        setAdherenceForecast(data.adherenceForecast);
        if (data.earlyNudgeSent && data.adherenceForecast.highestRiskDose) {
          const hr = data.adherenceForecast.highestRiskDose;
          showToast(
            `LSTM Early Nudge scheduled at ${hr.recommendedNudgeTime} for ${hr.medicineName} (${hr.missProbability}% miss risk).`,
            "success"
          );
        } else {
          showToast("LSTM adherence forecast updated.", "info");
        }
      }
    } finally {
      setIsForecasting(false);
    }
  };

  const takenCount = items.filter((i) => i.takenToday).length;
  const adherencePct = items.length > 0 ? Math.round((takenCount / items.length) * 100) : 0;

  return (
    <motion.section
      key="medicines"
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -8 }}
      transition={{ duration: 0.2 }}
      className="space-y-6"
    >
      {/* Active Due Dose Alarm Banner */}
      {dueAlert && (
        <div className="p-4 rounded-2xl bg-[#0A8571] text-white flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-md">
          <div className="flex items-center gap-3">
            <Bell className="w-5 h-5 animate-bounce shrink-0" />
            <div>
              <p className="text-sm font-bold">
                Time to take {dueAlert.medicineName} ({dueAlert.dosage})
              </p>
              <p className="text-xs text-teal-100">
                Scheduled: {dueAlert.scheduledTime} &middot; {dueAlert.mealTiming}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => toggleTaken(dueAlert.id)}
            className="px-4 py-2 rounded-xl bg-white text-[#0A8571] text-xs font-bold cursor-pointer shrink-0"
          >
            Mark as Taken
          </button>
        </div>
      )}

      {/* Header & Adherence Bar */}
      <div className="surface-card p-6 rounded-2xl flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-[#0E1C31]">Medicine Schedule &amp; Dose Reminders</h2>
          <p className="text-xs text-[#64748B] mt-1">
            Never miss a dose—automatic browser + email alerts at your exact medicine times, or scan a prescription with AI.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <div className="inline-flex items-center gap-1.5 bg-white border border-[#E2E8F0] rounded-xl px-3 py-1.5 text-xs">
            <Languages className="w-3.5 h-3.5 text-[#0A8571]" />
            <select
              value={preferredLanguage}
              onChange={(e) => setPreferredLanguage(e.target.value)}
              aria-label="Preferred language"
              className="bg-transparent font-semibold text-[#0E1C31] focus:outline-none cursor-pointer"
            >
              {["English", "Hindi", "Marathi", "Tamil", "Telugu", "Bengali", "Gujarati"].map((lang) => (
                <option key={lang} value={lang}>
                  {lang}
                </option>
              ))}
            </select>
          </div>
          <div className="px-3.5 py-2 rounded-xl bg-[#F0FDFA] border border-[#CCFBF1] text-xs font-mono text-[#0A8571]">
            Today: <strong>{takenCount}/{items.length}</strong> taken ({adherencePct}%)
          </div>
          <button
            type="button"
            onClick={requestBrowserNotifications}
            className="px-3.5 py-2 rounded-xl bg-[#0E1C31] hover:bg-[#1E293B] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Bell className="w-3.5 h-3.5" />
            <span>{notifPermission === "granted" ? "Alerts Enabled" : "Enable Browser Alerts"}</span>
          </button>
        </div>
      </div>

      {/* LSTM Medication Non-Adherence Forecasting */}
      <div className="surface-card p-5 rounded-2xl space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-xs font-mono font-bold text-[#0A8571] uppercase">
              <TrendingDown className="w-4 h-4" />
              <span>LSTM Medication Non-Adherence Forecast</span>
            </div>
            <p className="text-xs text-[#64748B] mt-0.5">
              Sequence model over your <code className="font-mono">lastTakenAt</code> history &amp; time-of-day windows to predict doses at risk of being missed and trigger earlier nudges.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => runAdherenceForecast(false)}
              disabled={isForecasting || items.length === 0}
              className="px-3.5 py-2 rounded-xl border border-[#E2E8F0] bg-white hover:bg-[#F8FAFC] disabled:opacity-50 text-xs font-semibold text-[#0E1C31] cursor-pointer"
            >
              {isForecasting ? "Running..." : "Refresh Forecast"}
            </button>
            <button
              type="button"
              onClick={() => runAdherenceForecast(true)}
              disabled={isForecasting || items.length === 0}
              className="px-3.5 py-2 rounded-xl bg-[#0A8571] hover:bg-[#076B5B] disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Trigger Early Nudge</span>
            </button>
          </div>
        </div>

        {adherenceForecast && adherenceForecast.forecasts.length > 0 ? (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl px-4 py-2.5 text-xs">
              <span>
                Predicted Daily Adherence:{" "}
                <strong className="text-[#0A8571] font-mono">
                  {adherenceForecast.overallAdherenceForecastPct}%
                </strong>
              </span>
              {adherenceForecast.highestRiskDose && (
                <span className="text-amber-800 bg-amber-50 border border-amber-200 px-2.5 py-1 rounded-lg font-medium">
                  Highest Miss Risk: <strong>{adherenceForecast.highestRiskDose.medicineName}</strong> (
                  {adherenceForecast.highestRiskDose.missProbability}% at{" "}
                  {adherenceForecast.highestRiskDose.scheduledTime}) &rarr; Nudge at{" "}
                  <strong>{adherenceForecast.highestRiskDose.recommendedNudgeTime}</strong>
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
              {adherenceForecast.forecasts.map((f) => (
                <div key={f.id} className="p-3 rounded-xl border border-[#E2E8F0] bg-white space-y-1.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-[#0E1C31]">
                      {f.medicineName} <span className="text-[#64748B] font-normal">({f.scheduledTime})</span>
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-bold ${
                        f.riskBand === "High"
                          ? "bg-rose-50 text-rose-700 border border-rose-200"
                          : f.riskBand === "Elevated"
                          ? "bg-amber-50 text-amber-700 border border-amber-200"
                          : "bg-emerald-50 text-emerald-700 border border-emerald-200"
                      }`}
                    >
                      {f.missProbability}% miss risk · Nudge {f.recommendedNudgeTime}
                    </span>
                  </div>
                  <div className="w-full h-1.5 bg-[#E2E8F0] rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full ${
                        f.riskBand === "High"
                          ? "bg-rose-600"
                          : f.riskBand === "Elevated"
                          ? "bg-amber-500"
                          : "bg-emerald-600"
                      }`}
                      style={{ width: `${f.missProbability}%` }}
                    />
                  </div>
                  <p className="text-[11px] text-[#64748B]">{f.reason}</p>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <p className="text-xs text-[#64748B]">
            Add at least one medicine schedule below to compute LSTM miss-risk probabilities and early nudge times.
          </p>
        )}
      </div>

      {/* Medical Terminology Plain-Language Translator */}
      <div className="surface-card p-5 rounded-2xl space-y-3">
        <div className="flex items-center gap-2 text-xs font-mono font-bold text-[#0A8571] uppercase">
          <Languages className="w-4 h-4" />
          <span>Plain-Language Medical Translator ({preferredLanguage})</span>
        </div>
        <div className="flex flex-col sm:flex-row gap-2.5">
          <input
            type="text"
            placeholder="Paste confusing prescription or lab terms (e.g. Tab Metformin 500mg BD PC, HbA1c 8.1%)"
            value={jargonInput}
            onChange={(e) => setJargonInput(e.target.value)}
            className="flex-1 px-3.5 py-2 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] text-xs focus:outline-none focus:ring-2 focus:ring-[#0A8571]"
          />
          <button
            type="button"
            disabled={translatingId === "jargon"}
            onClick={() => translateMedicalText(jargonInput)}
            className="px-4 py-2 rounded-xl bg-[#0A8571] hover:bg-[#076B5B] disabled:opacity-50 text-white text-xs font-semibold cursor-pointer shrink-0"
          >
            {translatingId === "jargon" ? "Translating..." : `Explain in ${preferredLanguage}`}
          </button>
        </div>
        {jargonResult && (
          <div className="p-3.5 rounded-xl bg-[#F0FDFA] border border-[#CCFBF1] space-y-2 text-xs">
            <div className="flex items-start justify-between gap-2">
              <p className="text-[#0E1C31] font-medium leading-relaxed">{jargonResult.plainExplanation}</p>
              <button
                type="button"
                onClick={() => speakText(jargonResult.plainExplanation, preferredLanguage)}
                className="px-2.5 py-1 rounded-lg bg-[#0A8571] text-white text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer shrink-0"
              >
                <Volume2 className="w-3.5 h-3.5" />
                <span>Listen</span>
              </button>
            </div>
            {jargonResult.jargonExplained.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {jargonResult.jargonExplained.map((j, idx) => (
                  <span key={idx} className="px-2.5 py-0.5 rounded-full bg-white border border-[#99F6E4] text-[11px] text-[#0A8571]">
                    <strong>{j.term}:</strong> {j.simpleMeaning}
                  </span>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Add Medicine + Scan Prescription */}
        <div className="space-y-5">
          <div className="surface-card p-5 rounded-2xl space-y-3 border-dashed border-[#0A8571]/40 bg-[#F0FDFA]/40">
            <h3 className="text-xs font-mono font-bold text-[#0A8571] uppercase">AI Prescription Scanner</h3>
            <p className="text-[11px] text-[#475569]">
              Upload a photo of your prescription to auto-create all medicine reminders with timings.
            </p>
            <label className="w-full py-2.5 px-4 rounded-xl bg-[#0A8571] hover:bg-[#076B5B] text-white text-xs font-semibold inline-flex items-center justify-center gap-2 cursor-pointer">
              <input
                type="file"
                accept="image/*,application/pdf"
                onChange={handlePrescriptionUpload}
                disabled={isScanningRx}
                className="hidden"
              />
              {isScanningRx ? <Loader2 className="w-4 h-4 animate-spin" /> : <UploadCloud className="w-4 h-4" />}
              <span>{isScanningRx ? "Scanning Prescription..." : "Scan Prescription (Gemini AI)"}</span>
            </label>
          </div>

          <form onSubmit={handleAddMedicine} className="surface-card p-5 rounded-2xl space-y-3.5">
            <h3 className="text-xs font-mono font-bold text-[#0E1C31] uppercase">Add Medicine Manually</h3>
            <div>
              <label className="text-[11px] font-semibold text-[#475569] block mb-1">Medicine Name</label>
              <input
                type="text"
                placeholder="e.g. Clopidogrel / Metformin"
                value={medicineName}
                onChange={(e) => setMedicineName(e.target.value)}
                required
                className="w-full px-3 py-2 rounded-xl border border-[#E2E8F0] text-xs"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-[11px] font-semibold text-[#475569] block mb-1">Dosage</label>
                <input
                  type="text"
                  value={dosage}
                  onChange={(e) => setDosage(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-[#E2E8F0] text-xs"
                />
              </div>
              <div>
                <label className="text-[11px] font-semibold text-[#475569] block mb-1">Time (24h)</label>
                <input
                  type="time"
                  value={scheduledTime}
                  onChange={(e) => setScheduledTime(e.target.value)}
                  required
                  className="w-full px-3 py-2 rounded-xl border border-[#E2E8F0] text-xs font-mono"
                />
              </div>
            </div>
            <div>
              <label className="text-[11px] font-semibold text-[#475569] block mb-1">Meal Instruction</label>
              <select
                value={mealTiming}
                onChange={(e) => setMealTiming(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-[#E2E8F0] bg-white text-xs"
              >
                <option value="Before Breakfast">Before Breakfast (Empty Stomach)</option>
                <option value="After Breakfast">After Breakfast</option>
                <option value="After Lunch">After Lunch</option>
                <option value="Before Dinner">Before Dinner</option>
                <option value="After Dinner">After Dinner</option>
                <option value="Bedtime">Bedtime</option>
              </select>
            </div>
            <div>
              <label className="text-[11px] font-semibold text-[#475569] block mb-1">Notes (Optional)</label>
              <input
                type="text"
                placeholder="e.g. Take with warm water"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-[#E2E8F0] text-xs"
              />
            </div>
            <button
              type="submit"
              disabled={isSaving}
              className="w-full py-2.5 rounded-xl bg-[#0A8571] hover:bg-[#076B5B] disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>{isSaving ? "Saving..." : "Add Medicine Reminder"}</span>
            </button>
          </form>
        </div>

        {/* Scheduled Medicines List */}
        <div className="lg:col-span-2 space-y-3">
          {items.length === 0 ? (
            <div className="surface-card p-12 rounded-2xl text-center space-y-2">
              <Pill className="w-9 h-9 text-[#94A3B8] mx-auto" />
              <h3 className="text-sm font-bold text-[#0E1C31]">No Medicine Reminders Yet</h3>
              <p className="text-xs text-[#64748B]">
                Add your medicines on the left or upload a prescription image to avoid dose confusion.
              </p>
            </div>
          ) : (
            items.map((item) => (
              <div
                key={item.id}
                className={`surface-card p-4 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
                  item.takenToday ? "bg-[#F0FDF4]/60 border-[#BBF7D0]" : ""
                }`}
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="px-2.5 py-0.5 rounded-lg bg-[#0E1C31] text-white text-xs font-mono font-bold inline-flex items-center gap-1">
                      <Clock className="w-3 h-3" />
                      {item.scheduledTime}
                    </span>
                    <span className="px-2.5 py-0.5 rounded-full bg-[#F0FDFA] border border-[#CCFBF1] text-[11px] font-semibold text-[#0A8571]">
                      {item.mealTiming}
                    </span>
                    {item.takenToday && (
                      <span className="px-2 py-0.5 rounded-full bg-[#ECFDF5] text-[#0FA38A] text-[11px] font-semibold inline-flex items-center gap-1">
                        <CheckCircle2 className="w-3 h-3" />
                        Taken Today
                      </span>
                    )}
                  </div>
                  <h4 className="text-sm font-bold text-[#0E1C31]">
                    {item.medicineName} <span className="font-normal text-[#475569]">({item.dosage})</span>
                  </h4>
                  {item.notes && <p className="text-xs text-[#64748B]">{item.notes}</p>}
                  {item.plainExplanation && (
                    <div className="flex items-start justify-between gap-2 text-xs text-[#0A8571] bg-[#F0FDFA] border border-[#CCFBF1] px-2.5 py-1.5 rounded-lg mt-1">
                      <p className="leading-relaxed">
                        <strong>{item.preferredLanguage || preferredLanguage}:</strong> {item.plainExplanation}
                      </p>
                      <button
                        type="button"
                        onClick={() => speakText(item.plainExplanation!, item.preferredLanguage || preferredLanguage)}
                        className="px-2 py-0.5 rounded bg-[#0A8571] text-white text-[10px] font-semibold inline-flex items-center gap-1 cursor-pointer shrink-0"
                        title={`Listen in ${item.preferredLanguage || preferredLanguage}`}
                      >
                        <Volume2 className="w-3 h-3" />
                        <span>Listen</span>
                      </button>
                    </div>
                  )}
                </div>

                <div className="flex items-center gap-2 shrink-0 flex-wrap">
                  <button
                    type="button"
                    disabled={translatingId === item.id}
                    onClick={() =>
                      translateMedicalText(
                        `${item.medicineName} ${item.dosage} ${item.mealTiming} ${item.notes || ""}`,
                        item.id
                      )
                    }
                    className="px-2.5 py-2 rounded-xl border border-[#E2E8F0] bg-white hover:bg-[#F8FAFC] text-xs font-semibold text-[#0A8571] inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Languages className="w-3.5 h-3.5" />
                    <span>{translatingId === item.id ? "..." : preferredLanguage}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => triggerTestReminder(item)}
                    className="px-3 py-2 rounded-xl border border-[#E2E8F0] bg-white hover:bg-[#F8FAFC] text-xs font-semibold text-[#0E1C31] inline-flex items-center gap-1 cursor-pointer"
                    title="Send Reminder Now"
                  >
                    <Send className="w-3.5 h-3.5 text-[#0A8571]" />
                    <span>Remind</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => toggleTaken(item.id)}
                    className={`px-3 py-2 rounded-xl text-xs font-semibold cursor-pointer ${
                      item.takenToday
                        ? "bg-[#ECFDF5] text-[#065F46] border border-[#A7F3D0]"
                        : "bg-[#0A8571] hover:bg-[#076B5B] text-white"
                    }`}
                  >
                    {item.takenToday ? "Undo" : "Mark Taken"}
                  </button>
                  <button
                    type="button"
                    onClick={() => deleteItem(item.id)}
                    aria-label="Delete schedule"
                    className="p-2 rounded-xl border border-[#E2E8F0] text-rose-600 hover:bg-rose-50 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </motion.section>
  );
}
