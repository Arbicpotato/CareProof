"use client";

import React, { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { onAuthStateChanged } from "firebase/auth";
import { auth } from "@/lib/firebase";
import { Printer, ArrowLeft, Loader2 } from "lucide-react";
import type { AdmissionRecord } from "@/app/api/nursing/route";
import type { LabOrderRecord } from "@/app/api/lab/route";
import type { InvoiceRecord } from "@/app/api/billing/route";

export default function PrintableDocumentPage() {
  const params = useParams<{ type: string; id: string }>();
  const docType = params?.type || "invoice";
  const docId = decodeURIComponent(params?.id || "");

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [admission, setAdmission] = useState<AdmissionRecord | null>(null);
  const [labOrder, setLabOrder] = useState<LabOrderRecord | null>(null);
  const [invoice, setInvoice] = useState<InvoiceRecord | null>(null);

  useEffect(() => {
    return onAuthStateChanged(auth, async (u) => {
      if (!u) {
        setError("Please sign in to view printable clinical documents.");
        setLoading(false);
        return;
      }
      try {
        const token = await u.getIdToken();
        const headers = { Authorization: `Bearer ${token}` };

        if (docType === "discharge") {
          const res = await fetch("/api/nursing", { headers });
          const data = await res.json();
          const match = (data.admissions as AdmissionRecord[] | undefined)?.find((a) => a.id === docId);
          if (!match) setError("Discharge summary record not found.");
          else setAdmission(match);
        } else if (docType === "lab") {
          const res = await fetch("/api/lab", { headers });
          const data = await res.json();
          const match = (data.orders as LabOrderRecord[] | undefined)?.find((o) => o.id === docId);
          if (!match) setError("Lab report not found.");
          else setLabOrder(match);
        } else {
          const res = await fetch("/api/billing", { headers });
          const data = await res.json();
          const match = (data.invoices as InvoiceRecord[] | undefined)?.find((i) => i.id === docId);
          if (!match) setError("Invoice record not found.");
          else setInvoice(match);
        }
      } catch {
        setError("Failed to load printable record.");
      } finally {
        setLoading(false);
      }
    });
  }, [docType, docId]);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F8FAFC] text-[#0A8571] gap-2 text-sm">
        <Loader2 className="w-4 h-4 animate-spin" />
        <span>Preparing clinical document...</span>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F8FAFC] py-8 px-4 print:bg-white print:py-0">
      <div className="max-w-3xl mx-auto space-y-4">
        <div className="flex items-center justify-between print:hidden">
          <Link
            href="/dashboard"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#475569] hover:text-[#0E1C31]"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Dashboard</span>
          </Link>
          <button
            type="button"
            onClick={() => window.print()}
            className="px-4 py-2 rounded-xl bg-[#0A8571] text-white text-xs font-semibold inline-flex items-center gap-2 cursor-pointer"
          >
            <Printer className="w-4 h-4" />
            <span>Print / Save PDF</span>
          </button>
        </div>

        <div className="bg-white border border-[#E2E8F0] rounded-2xl p-8 space-y-6 print:border-0 print:p-2">
          <div className="border-b border-[#E2E8F0] pb-4 flex justify-between items-start">
            <div>
              <h1 className="text-xl font-bold text-[#0E1C31]">MediFlow AI · Clinical Document</h1>
              <p className="text-xs text-[#64748B] font-mono uppercase mt-1">
                Document Type: {docType} · ID: {docId}
              </p>
            </div>
            <span className="text-xs font-mono text-[#0A8571]">
              Printed {new Date().toLocaleDateString()}
            </span>
          </div>

          {error && <p className="text-sm text-rose-700 font-medium">{error}</p>}

          {admission && (
            <div className="space-y-4 text-sm">
              <h2 className="text-lg font-bold text-[#0E1C31]">Inpatient Discharge Summary</h2>
              <div className="grid grid-cols-2 gap-3 text-xs bg-[#F8FAFC] p-4 rounded-xl border border-[#E2E8F0]">
                <div><strong>Patient:</strong> {admission.patientName}</div>
                <div><strong>Hospital:</strong> {admission.hospitalName}</div>
                <div><strong>Ward / Bed:</strong> {admission.ward} · {admission.bedCode}</div>
                <div><strong>Attending Doctor:</strong> {admission.attendingDoctor}</div>
                <div><strong>Admitted:</strong> {new Date(admission.admittedAt).toLocaleString()}</div>
                <div><strong>Status:</strong> {admission.status.toUpperCase()}</div>
              </div>
              <div>
                <h3 className="text-xs font-bold uppercase text-[#475569] mb-1">Handover &amp; Care Notes</h3>
                <p className="text-xs text-[#0E1C31]">{admission.handoverNotes}</p>
              </div>
              <div>
                <h3 className="text-xs font-bold uppercase text-[#475569] mb-1">
                  Recorded MAR Doses ({admission.marLogs?.length || 0})
                </h3>
                <ul className="text-xs space-y-1">
                  {(admission.marLogs || []).map((m, i) => (
                    <li key={i}>• {m.medicine} ({m.dose}) — {new Date(m.at).toLocaleString()}</li>
                  ))}
                </ul>
              </div>
            </div>
          )}

          {labOrder && (
            <div className="space-y-4 text-sm">
              <h2 className="text-lg font-bold text-[#0E1C31]">Verified Laboratory Report</h2>
              <div className="grid grid-cols-2 gap-3 text-xs bg-[#F8FAFC] p-4 rounded-xl border border-[#E2E8F0]">
                <div><strong>Patient:</strong> {labOrder.patientName}</div>
                <div><strong>Sample Barcode:</strong> {labOrder.sampleBarcode}</div>
                <div><strong>Test:</strong> {labOrder.testName}</div>
                <div><strong>Department:</strong> {labOrder.department}</div>
              </div>
              <div className="p-4 rounded-xl border border-[#CCFBF1] bg-[#F0FDFA] text-xs space-y-1">
                <div className="text-base font-bold text-[#0A8571]">
                  Result: {labOrder.resultValue || "Pending"} {labOrder.unit || ""}
                </div>
                {labOrder.referenceRange && <div>Reference Range: {labOrder.referenceRange}</div>}
                {labOrder.isCritical && (
                  <div className="text-rose-700 font-bold">CRITICAL RESULT FLAGGED</div>
                )}
              </div>
            </div>
          )}

          {invoice && (
            <div className="space-y-4 text-sm">
              <h2 className="text-lg font-bold text-[#0E1C31]">Itemized Hospital Invoice</h2>
              <div className="grid grid-cols-2 gap-3 text-xs bg-[#F8FAFC] p-4 rounded-xl border border-[#E2E8F0]">
                <div><strong>Invoice No:</strong> {invoice.invoiceNo}</div>
                <div><strong>Patient:</strong> {invoice.patientName}</div>
                <div><strong>Hospital:</strong> {invoice.hospitalName}</div>
                <div><strong>Status:</strong> {invoice.status.toUpperCase()}</div>
              </div>
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="border-b border-[#E2E8F0] text-left text-[#64748B]">
                    <th className="py-2">Category</th>
                    <th className="py-2">Description</th>
                    <th className="py-2 text-right">Amount (INR)</th>
                  </tr>
                </thead>
                <tbody>
                  {invoice.items.map((it, idx) => (
                    <tr key={idx} className="border-b border-[#F1F5F9]">
                      <td className="py-2">{it.category}</td>
                      <td className="py-2">{it.description}</td>
                      <td className="py-2 text-right font-mono">₹{it.amountInr.toLocaleString()}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className="text-right text-sm font-bold text-[#0E1C31] space-y-0.5">
                <div>Total: ₹{invoice.totalAmountInr.toLocaleString()}</div>
                <div className="text-xs text-[#0FA38A]">Paid: ₹{invoice.paidAmountInr.toLocaleString()}</div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
