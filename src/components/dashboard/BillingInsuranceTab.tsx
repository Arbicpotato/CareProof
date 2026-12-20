"use client";

import React, { useState, useEffect, useCallback } from "react";
import { motion } from "framer-motion";
import Link from "next/link";
import { Receipt, ShieldCheck, AlertTriangle, CheckCircle2, Printer } from "lucide-react";
import { auth } from "@/lib/firebase";
import { authFetch } from "@/lib/authFetch";
import type { InvoiceRecord, InsuranceClaimRecord } from "@/app/api/billing/route";
import { ShowToastFn } from "./types";

interface BillingInsuranceTabProps {
  showToast: ShowToastFn;
}

export default function BillingInsuranceTab({ showToast }: BillingInsuranceTabProps) {
  const [invoices, setInvoices] = useState<InvoiceRecord[]>([]);
  const [claims, setClaims] = useState<InsuranceClaimRecord[]>([]);
  const [patientName, setPatientName] = useState("");
  const [description, setDescription] = useState("ICU Stabilization & Procedure");
  const [amountInr, setAmountInr] = useState(25000);
  const [insurerName, setInsurerName] = useState("PM-JAY / Star Health");
  const [policyNumber, setPolicyNumber] = useState("POL-2026-8841");
  const [hasDischargeDoc, setHasDischargeDoc] = useState(true);
  const [hasLabSummary, setHasLabSummary] = useState(true);

  const loadBilling = useCallback(async () => {
    try {
      const token = await auth.currentUser?.getIdToken();
      if (!token) return;
      const res = await fetch("/api/billing", {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) return;
      const data = await res.json();
      if (Array.isArray(data.invoices)) setInvoices(data.invoices);
      if (Array.isArray(data.claims)) setClaims(data.claims);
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
        const res = await fetch("/api/billing", {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!res.ok || !active) return;
        const data = await res.json();
        if (!active) return;
        if (Array.isArray(data.invoices)) setInvoices(data.invoices);
        if (Array.isArray(data.claims)) setClaims(data.claims);
      } catch {
        // Silent load
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const createInvoice = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await authFetch("/api/billing", {
      action: "create_invoice",
      patientName,
      items: [{ category: "Procedure", description, amountInr }],
    });
    if (res.ok) {
      setPatientName("");
      showToast("Itemized invoice generated.", "success");
      await loadBilling();
    } else {
      const data = await res.json();
      showToast(data.error || "Could not create invoice.", "error");
    }
  };

  const markPaid = async (inv: InvoiceRecord) => {
    const remaining = Math.max(1, inv.totalAmountInr - inv.paidAmountInr);
    const res = await authFetch("/api/billing", {
      action: "record_payment",
      id: inv.id,
      amountInr: remaining,
    });
    if (res.ok) {
      showToast(`Invoice ${inv.invoiceNo} settled!`, "success");
      await loadBilling();
    }
  };

  const submitClaim = async (invoiceId: string) => {
    const res = await authFetch("/api/billing", {
      action: "submit_claim",
      invoiceId,
      insurerName,
      policyNumber,
      hasDischargeDoc,
      hasLabSummary,
    });
    const data = await res.json();
    if (res.ok && data.claim) {
      showToast(
        data.claim.missingDocs?.length
          ? `Claim drafted with missing docs: ${data.claim.missingDocs.join(", ")}`
          : `Insurance claim ${data.claim.claimNo} submitted!`,
        data.claim.missingDocs?.length ? "info" : "success"
      );
      await loadBilling();
    } else {
      showToast(data.error || "Claim submission failed.", "error");
    }
  };

  return (
    <motion.section
      key="billing_insurance"
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -8 }}
      transition={{ duration: 0.2 }}
      className="space-y-6"
    >
      <div className="surface-card p-6 rounded-2xl space-y-4">
        <div className="border-b border-[#E5E7EB] pb-3">
          <h2 className="text-lg font-bold text-[#111827] flex items-center gap-2">
            <Receipt className="w-5 h-5 text-[#0F766E]" />
            <span>Unified Hospital Billing &amp; Insurance Claims</span>
          </h2>
          <p className="text-xs text-[#6B7280] mt-0.5">
            Generate itemized invoices, reconcile payments, and validate insurance claim packets before submission.
          </p>
        </div>

        <form onSubmit={createInvoice} className="flex flex-wrap gap-2 text-xs">
          <input
            type="text"
            placeholder="Patient Name"
            value={patientName}
            onChange={(e) => setPatientName(e.target.value)}
            required
            className="flex-1 px-3 py-2 rounded-xl border border-[#E5E7EB] bg-[#FAF9F6]"
          />
          <input
            type="text"
            placeholder="Service Description"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className="flex-1 px-3 py-2 rounded-xl border border-[#E5E7EB] bg-[#FAF9F6]"
          />
          <input
            type="number"
            value={amountInr}
            onChange={(e) => setAmountInr(Number(e.target.value))}
            className="w-28 px-3 py-2 rounded-xl border border-[#E5E7EB] bg-[#FAF9F6]"
          />
          <button type="submit" className="px-4 py-2 rounded-xl bg-[#0F766E] text-white font-semibold cursor-pointer">
            Create Invoice
          </button>
        </form>

        <div className="flex flex-wrap items-center gap-3 pt-1 text-xs">
          <input
            type="text"
            value={insurerName}
            onChange={(e) => setInsurerName(e.target.value)}
            placeholder="Insurer"
            className="px-3 py-1.5 rounded-xl border border-[#E5E7EB] bg-white"
          />
          <input
            type="text"
            value={policyNumber}
            onChange={(e) => setPolicyNumber(e.target.value)}
            placeholder="Policy No"
            className="px-3 py-1.5 rounded-xl border border-[#E5E7EB] bg-white font-mono"
          />
          <label className="inline-flex items-center gap-1 cursor-pointer">
            <input type="checkbox" checked={hasDischargeDoc} onChange={(e) => setHasDischargeDoc(e.target.checked)} />
            Discharge Doc
          </label>
          <label className="inline-flex items-center gap-1 cursor-pointer">
            <input type="checkbox" checked={hasLabSummary} onChange={(e) => setHasLabSummary(e.target.checked)} />
            Lab Summary
          </label>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="surface-card p-5 rounded-2xl space-y-3">
          <h3 className="text-sm font-bold text-[#111827]">Itemized Invoices ({invoices.length})</h3>
          {invoices.map((inv) => (
            <div key={inv.id} className="p-3.5 rounded-xl border border-[#E5E7EB] bg-[#FAF9F6] space-y-2 text-xs">
              <div className="flex justify-between font-bold text-[#111827]">
                <span>{inv.invoiceNo} · {inv.patientName}</span>
                <span className="font-mono text-[#0F766E]">₹{inv.totalAmountInr.toLocaleString()}</span>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-mono uppercase text-[10px] px-2 py-0.5 rounded bg-white border border-[#E5E7EB]">
                  {inv.status} (Paid ₹{inv.paidAmountInr.toLocaleString()})
                </span>
                <div className="flex gap-2">
                  {inv.status !== "paid" && (
                    <button
                      type="button"
                      onClick={() => markPaid(inv)}
                      className="px-2.5 py-1 rounded-lg bg-[#0F766E] text-white font-semibold cursor-pointer"
                    >
                      Settle
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => submitClaim(inv.id)}
                    className="px-2.5 py-1 rounded-lg bg-[#0F172A] text-white font-semibold cursor-pointer"
                  >
                    File Claim
                  </button>
                  <Link
                    href={`/print/invoice/${inv.id}`}
                    className="px-2.5 py-1 rounded-lg border border-[#E5E7EB] bg-white font-semibold inline-flex items-center gap-1"
                  >
                    <Printer className="w-3 h-3" />
                    <span>Print</span>
                  </Link>
                </div>
              </div>
            </div>
          ))}
        </div>

        <div className="surface-card p-5 rounded-2xl space-y-3">
          <h3 className="text-sm font-bold text-[#111827] flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-[#0F766E]" />
            <span>Insurance Claims ({claims.length})</span>
          </h3>
          {claims.map((c) => (
            <div key={c.id} className="p-3.5 rounded-xl border border-[#E5E7EB] bg-[#FAF9F6] space-y-1.5 text-xs">
              <div className="flex justify-between font-bold text-[#111827]">
                <span>{c.claimNo} · {c.insurerName}</span>
                <span className="font-mono uppercase text-[10px] text-[#0F766E]">{c.status}</span>
              </div>
              <p className="text-[#475569]">
                {c.patientName} · Policy {c.policyNumber} · ₹{c.claimedAmountInr.toLocaleString()}
              </p>
              {c.missingDocs?.length > 0 ? (
                <div className="text-rose-700 font-semibold flex items-center gap-1">
                  <AlertTriangle className="w-3.5 h-3.5" />
                  <span>Missing: {c.missingDocs.join(", ")}</span>
                </div>
              ) : (
                <div className="text-emerald-700 font-semibold flex items-center gap-1">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>All required claim documents attached</span>
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
    </motion.section>
  );
}
