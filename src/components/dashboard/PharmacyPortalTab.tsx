"use client";

import React, { useState, useEffect, useCallback } from "react";
import { motion } from "framer-motion";
import { Pill, PackagePlus, AlertTriangle, CheckCircle2 } from "lucide-react";
import { auth } from "@/lib/firebase";
import { authFetch } from "@/lib/authFetch";
import type { PrescriptionRecord, PharmacyBatchItem } from "@/app/api/pharmacy/route";
import { ShowToastFn } from "./types";

interface PharmacyPortalTabProps {
  showToast: ShowToastFn;
}

type InventoryRow = PharmacyBatchItem & { isNearExpiry?: boolean; isLowStock?: boolean };

export default function PharmacyPortalTab({ showToast }: PharmacyPortalTabProps) {
  const [prescriptions, setPrescriptions] = useState<PrescriptionRecord[]>([]);
  const [inventory, setInventory] = useState<InventoryRow[]>([]);
  const [medName, setMedName] = useState("");
  const [batchNo, setBatchNo] = useState("");
  const [expiryDate, setExpiryDate] = useState("");
  const [quantity, setQuantity] = useState(100);

  const loadPharmacy = useCallback(async () => {
    try {
      const token = await auth.currentUser?.getIdToken();
      if (!token) return;
      const res = await fetch("/api/pharmacy", {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) return;
      const data = await res.json();
      if (Array.isArray(data.prescriptions)) setPrescriptions(data.prescriptions);
      if (Array.isArray(data.inventory)) setInventory(data.inventory);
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
        const res = await fetch("/api/pharmacy", {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!res.ok || !active) return;
        const data = await res.json();
        if (!active) return;
        if (Array.isArray(data.prescriptions)) setPrescriptions(data.prescriptions);
        if (Array.isArray(data.inventory)) setInventory(data.inventory);
      } catch {
        // Silent load
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const dispenseRx = async (id: string) => {
    const res = await authFetch("/api/pharmacy", { action: "dispense_rx", id });
    if (res.ok) {
      showToast("Prescription dispensed & patient medicine reminders synced!", "success");
      await loadPharmacy();
    } else {
      const data = await res.json();
      showToast(data.error || "Dispense failed.", "error");
    }
  };

  const addBatch = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await authFetch("/api/pharmacy", {
      action: "add_stock",
      medicineName: medName,
      batchNo,
      expiryDate,
      quantity,
    });
    if (res.ok) {
      setMedName("");
      setBatchNo("");
      showToast("Inventory batch added.", "success");
      await loadPharmacy();
    } else {
      showToast("Provide medicine name, batch no, and expiry date.", "error");
    }
  };

  return (
    <motion.section
      key="pharmacy_portal"
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -8 }}
      transition={{ duration: 0.2 }}
      className="space-y-6"
    >
      <div className="surface-card p-6 rounded-2xl space-y-4">
        <div className="border-b border-[#E5E7EB] pb-3">
          <h2 className="text-lg font-bold text-[#111827] flex items-center gap-2">
            <Pill className="w-5 h-5 text-[#0F766E]" />
            <span>Pharmacy Dispensing Queue</span>
          </h2>
          <p className="text-xs text-[#6B7280] mt-0.5">
            Verify digital prescriptions, review allergy warnings, dispense stock, and auto-update patient reminder schedules.
          </p>
        </div>

        {prescriptions.length === 0 ? (
          <p className="text-xs text-[#6B7280]">No prescriptions in queue yet.</p>
        ) : (
          <div className="space-y-3">
            {prescriptions.map((rx) => (
              <div key={rx.id} className="p-4 rounded-xl border border-[#E5E7EB] bg-[#FAF9F6] space-y-2 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold text-[#111827]">{rx.patientName}</span>
                  <span className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-bold uppercase ${rx.status === "dispensed" ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-700"}`}>
                    {rx.status}
                  </span>
                </div>
                <div className="text-[#475569]">
                  {rx.items.map((it, i) => (
                    <span key={i} className="mr-3">
                      • {it.medicineName} ({it.dosage}, {it.frequency} @ {it.scheduledTime})
                    </span>
                  ))}
                </div>
                {rx.allergyWarnings?.length > 0 && (
                  <div className="p-2 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 font-semibold flex items-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5" />
                    <span>{rx.allergyWarnings.join(" · ")}</span>
                  </div>
                )}
                {rx.status === "pending" && (
                  <button
                    type="button"
                    onClick={() => dispenseRx(rx.id)}
                    className="px-3.5 py-1.5 rounded-lg bg-[#0F766E] text-white font-semibold cursor-pointer inline-flex items-center gap-1.5"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Verify &amp; Dispense</span>
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Batch & Expiry Inventory */}
      <div className="surface-card p-6 rounded-2xl space-y-4">
        <h3 className="text-sm font-bold text-[#111827] flex items-center gap-2">
          <PackagePlus className="w-4 h-4 text-[#0F766E]" />
          <span>Pharmacy Batch &amp; Expiry Inventory</span>
        </h3>
        <form onSubmit={addBatch} className="flex flex-wrap gap-2 text-xs">
          <input
            type="text"
            placeholder="Medicine Name"
            value={medName}
            onChange={(e) => setMedName(e.target.value)}
            className="flex-1 px-3 py-2 rounded-xl border border-[#E5E7EB] bg-[#FAF9F6]"
          />
          <input
            type="text"
            placeholder="Batch No"
            value={batchNo}
            onChange={(e) => setBatchNo(e.target.value)}
            className="w-28 px-3 py-2 rounded-xl border border-[#E5E7EB] bg-[#FAF9F6]"
          />
          <input
            type="date"
            value={expiryDate}
            onChange={(e) => setExpiryDate(e.target.value)}
            className="px-3 py-2 rounded-xl border border-[#E5E7EB] bg-[#FAF9F6]"
          />
          <input
            type="number"
            value={quantity}
            onChange={(e) => setQuantity(Number(e.target.value))}
            className="w-20 px-3 py-2 rounded-xl border border-[#E5E7EB] bg-[#FAF9F6]"
          />
          <button
            type="submit"
            className="px-4 py-2 rounded-xl bg-[#0F172A] text-white font-semibold cursor-pointer"
          >
            Add Batch
          </button>
        </form>

        {inventory.length > 0 && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 text-xs">
            {inventory.map((b) => (
              <div key={b.id} className="p-3 rounded-xl border border-[#E5E7EB] bg-white flex items-center justify-between gap-2">
                <div>
                  <span className="font-bold text-[#111827]">{b.medicineName}</span>
                  <span className="text-[#6B7280] block text-[11px] font-mono">
                    Batch {b.batchNo} · Exp {b.expiryDate}
                  </span>
                </div>
                <div className="text-right">
                  <span className="font-mono font-bold text-[#0F766E] block">{b.quantity} units</span>
                  {(b.isLowStock || b.isNearExpiry) && (
                    <span className="text-[10px] font-bold text-rose-700">
                      {b.isNearExpiry ? "Near Expiry" : "Low Stock"}
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </motion.section>
  );
}
