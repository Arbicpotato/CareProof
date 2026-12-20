"use client";

import React, { useState, useEffect, useCallback } from "react";
import { motion } from "framer-motion";
import Link from "next/link";
import { FlaskConical, CheckCircle2, AlertTriangle, Barcode, Printer } from "lucide-react";
import { auth } from "@/lib/firebase";
import { authFetch } from "@/lib/authFetch";
import type { LabOrderRecord } from "@/app/api/lab/route";
import { ShowToastFn } from "./types";

interface LabPortalTabProps {
  showToast: ShowToastFn;
}

export default function LabPortalTab({ showToast }: LabPortalTabProps) {
  const [orders, setOrders] = useState<LabOrderRecord[]>([]);
  const [resultDraft, setResultDraft] = useState<
    Record<string, { value: string; unit: string; range: string; isCritical: boolean }>
  >({});

  const loadOrders = useCallback(async () => {
    try {
      const token = await auth.currentUser?.getIdToken();
      if (!token) return;
      const res = await fetch("/api/lab", {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) return;
      const data = await res.json();
      if (Array.isArray(data.orders)) setOrders(data.orders);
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
        const res = await fetch("/api/lab", {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!res.ok || !active) return;
        const data = await res.json();
        if (active && Array.isArray(data.orders)) setOrders(data.orders);
      } catch {
        // Silent load
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const collectSample = async (id: string) => {
    const res = await authFetch("/api/lab", { action: "collect_sample", id });
    if (res.ok) {
      showToast("Sample marked collected.", "success");
      await loadOrders();
    } else {
      showToast("Could not update sample status.", "error");
    }
  };

  const publishResult = async (id: string) => {
    const draft = resultDraft[id];
    if (!draft?.value?.trim()) {
      showToast("Enter result value before publishing.", "error");
      return;
    }
    const res = await authFetch("/api/lab", {
      action: "publish_result",
      id,
      resultValue: draft.value,
      unit: draft.unit,
      referenceRange: draft.range,
      isCritical: draft.isCritical,
    });
    if (res.ok) {
      showToast(
        draft.isCritical
          ? "CRITICAL result published & clinician alert triggered!"
          : "Lab result verified, published & synced to Health Passport.",
        draft.isCritical ? "info" : "success"
      );
      await loadOrders();
    } else {
      showToast("Failed to publish lab result.", "error");
    }
  };

  return (
    <motion.section
      key="lab_portal"
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -8 }}
      transition={{ duration: 0.2 }}
      className="surface-card p-6 rounded-2xl space-y-5"
    >
      <div className="border-b border-[#E5E7EB] pb-4">
        <h2 className="text-lg font-bold text-[#0E1C31] flex items-center gap-2">
          <FlaskConical className="w-5 h-5 text-[#0A8571]" />
          <span>Laboratory Diagnostics &amp; Sample Workflow</span>
        </h2>
        <p className="text-xs text-[#6B7280] mt-0.5">
          Track barcode samples, enter verified results, escalate critical values, and auto-sync reports to patients&apos; Health Passports.
        </p>
      </div>

      {orders.length === 0 ? (
        <p className="text-xs text-[#6B7280] py-6 text-center">
          No pending diagnostic orders. Physicians can create orders from the Doctor Workspace.
        </p>
      ) : (
        <div className="space-y-3">
          {orders.map((ord) => {
            const draft = resultDraft[ord.id] || { value: "", unit: "", range: "", isCritical: false };
            return (
              <div key={ord.id} className="p-4 rounded-xl border border-[#E5E7EB] bg-[#FAF9F6] space-y-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="font-bold text-[#0E1C31]">{ord.testName}</span>
                    <span className="text-[#6B7280] ml-2">· {ord.patientName}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="px-2 py-0.5 rounded bg-white border border-[#E5E7EB] font-mono text-[10px] inline-flex items-center gap-1">
                      <Barcode className="w-3 h-3 text-[#0A8571]" />
                      {ord.sampleBarcode}
                    </span>
                    <span className="px-2 py-0.5 rounded-full bg-[#F0FDFA] border border-[#CCFBF1] text-[#0A8571] font-mono text-[10px] uppercase font-bold">
                      {ord.status.replace("_", " ")}
                    </span>
                  </div>
                </div>

                {ord.status === "ordered" && (
                  <button
                    type="button"
                    onClick={() => collectSample(ord.id)}
                    className="px-3.5 py-1.5 rounded-lg bg-[#0E1C31] text-white font-semibold cursor-pointer"
                  >
                    Mark Sample Collected
                  </button>
                )}

                {ord.status === "collected" && (
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      placeholder="Value (e.g. 8.1)"
                      value={draft.value}
                      onChange={(e) =>
                        setResultDraft((prev) => ({ ...prev, [ord.id]: { ...draft, value: e.target.value } }))
                      }
                      className="w-28 px-2.5 py-1.5 rounded-lg border border-[#E5E7EB] bg-white"
                    />
                    <input
                      type="text"
                      placeholder="Unit (e.g. %)"
                      value={draft.unit}
                      onChange={(e) =>
                        setResultDraft((prev) => ({ ...prev, [ord.id]: { ...draft, unit: e.target.value } }))
                      }
                      className="w-24 px-2.5 py-1.5 rounded-lg border border-[#E5E7EB] bg-white"
                    />
                    <input
                      type="text"
                      placeholder="Ref Range"
                      value={draft.range}
                      onChange={(e) =>
                        setResultDraft((prev) => ({ ...prev, [ord.id]: { ...draft, range: e.target.value } }))
                      }
                      className="w-28 px-2.5 py-1.5 rounded-lg border border-[#E5E7EB] bg-white"
                    />
                    <label className="inline-flex items-center gap-1 text-rose-700 font-semibold cursor-pointer">
                      <input
                        type="checkbox"
                        checked={draft.isCritical}
                        onChange={(e) =>
                          setResultDraft((prev) => ({
                            ...prev,
                            [ord.id]: { ...draft, isCritical: e.target.checked },
                          }))
                        }
                      />
                      Critical
                    </label>
                    <button
                      type="button"
                      onClick={() => publishResult(ord.id)}
                      className="px-3.5 py-1.5 rounded-lg bg-[#0A8571] text-white font-semibold cursor-pointer"
                    >
                      Verify &amp; Publish
                    </button>
                  </div>
                )}

                {ord.status === "verified_published" && (
                  <div className="flex flex-wrap items-center justify-between gap-2 text-emerald-800 font-medium">
                    <div className="flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                      <span>
                        Result: <strong>{ord.resultValue} {ord.unit}</strong>
                        {ord.referenceRange ? ` (Ref: ${ord.referenceRange})` : ""}
                      </span>
                      {ord.isCritical && (
                        <span className="px-2 py-0.5 rounded bg-rose-100 text-rose-800 font-bold inline-flex items-center gap-1">
                          <AlertTriangle className="w-3 h-3" /> Critical
                        </span>
                      )}
                    </div>
                    <Link
                      href={`/print/lab/${ord.id}`}
                      className="px-2.5 py-1 rounded-lg border border-[#E5E7EB] bg-white text-[#0E1C31] font-semibold inline-flex items-center gap-1"
                    >
                      <Printer className="w-3 h-3" />
                      <span>Print Report</span>
                    </Link>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </motion.section>
  );
}
