"use client";

import React, { useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { motion, AnimatePresence } from "framer-motion";
import { ShieldCheck, Printer, X, ExternalLink } from "lucide-react";
import { MedicalReceipt } from "@/lib/db";

interface ReceiptsVaultTabProps {
  receipts: MedicalReceipt[];
}

export default function ReceiptsVaultTab({ receipts }: ReceiptsVaultTabProps) {
  const [selectedReceipt, setSelectedReceipt] = useState<MedicalReceipt | null>(null);

  return (
    <>
      <motion.section
        key="receipts"
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: -8 }}
        transition={{ duration: 0.2 }}
        className="space-y-6"
      >
        <div className="surface-card p-6 rounded-2xl flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
          <div>
            <h2 className="text-lg font-bold text-[#111827]">ERP Medical Receipts &amp; 80G Vault</h2>
            <p className="text-xs text-[#6B7280] mt-1">
              Permanent audit ledger storing itemized hospital billing nodes, cryptographic hashes, and 80G certificates.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold text-[#065F46] bg-[#ECFDF5] border border-[#A7F3D0] px-3 py-1.5 rounded-full inline-flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5" />
              80G Compliant
            </span>
            <span className="text-xs font-semibold text-[#0F766E] bg-[#F0FDFA] border border-[#CCFBF1] px-3 py-1.5 rounded-full tabular-nums">
              {receipts.length} Receipts
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {receipts.map((rcp) => (
            <div key={rcp.id || rcp.receiptId} className="surface-card surface-card-hover p-6 rounded-2xl space-y-4">
              <div className="flex justify-between items-start border-b border-[#E5E7EB] pb-3.5">
                <div>
                  <span className="text-[10px] font-mono font-semibold text-[#0F766E] uppercase tracking-wider block">
                    {rcp.taxExemptionCode}
                  </span>
                  <h3 className="font-bold text-sm text-[#111827] mt-0.5">{rcp.receiptId}</h3>
                  <p className="text-xs text-[#6B7280]">{rcp.hospitalName}</p>
                </div>
                <span className="px-2.5 py-1 bg-[#ECFDF5] text-[#065F46] text-xs font-semibold rounded-lg border border-[#A7F3D0] tabular-nums">
                  ₹{rcp.amountInr.toLocaleString()} ({rcp.amountEth})
                </span>
              </div>

              <div className="grid grid-cols-2 gap-4 text-xs">
                <div className="space-y-0.5">
                  <span className="text-[10px] font-mono text-[#6B7280] uppercase">Patient Beneficiary</span>
                  <p className="font-semibold text-[#111827]">{rcp.patientName}</p>
                  <span className="text-[11px] font-mono text-[#6B7280]">{rcp.patientId}</span>
                </div>
                <div className="space-y-0.5">
                  <span className="text-[10px] font-mono text-[#6B7280] uppercase">Supporter</span>
                  <p className="font-semibold text-[#111827]">{rcp.donorName}</p>
                  <span className="text-[11px] font-mono text-[#0F766E] uppercase">{rcp.paymentMethod}</span>
                </div>
              </div>

              <div className="bg-[#FAF9F6] p-3.5 rounded-xl border border-[#E5E7EB] space-y-2">
                <div className="flex justify-between text-[11px] font-semibold text-[#111827]">
                  <span>Hospital Billing Deposit</span>
                  <span>60% Direct Escrow</span>
                </div>
                <div className="w-full h-1.5 bg-[#E5E7EB] rounded-full overflow-hidden flex">
                  <div className="h-full bg-[#0F766E]" style={{ width: "60%" }} />
                  <div className="h-full bg-[#059669]" style={{ width: "20%" }} />
                  <div className="h-full bg-[#0284C7]" style={{ width: "20%" }} />
                </div>
                <div className="flex justify-between text-[10px] text-[#6B7280]">
                  <span>Pharmacy &amp; ICU: 20%</span>
                  <span>Post-Op Recovery: 20%</span>
                </div>
              </div>

              <div className="pt-1 flex items-center justify-between gap-2">
                <span className="text-[11px] font-mono text-[#6B7280] truncate max-w-[200px]">{rcp.txHash}</span>
                <button
                  type="button"
                  onClick={() => setSelectedReceipt(rcp)}
                  className="px-3.5 py-2 bg-[#111827] hover:bg-[#1F2937] text-white rounded-xl text-xs font-semibold transition-colors inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>80G Certificate</span>
                </button>
              </div>
            </div>
          ))}
        </div>
      </motion.section>

      {/* MODAL: 80G CERTIFICATE */}
      <AnimatePresence>
        {selectedReceipt && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 overflow-y-auto bg-[#111827]/60 backdrop-blur-xs flex items-center justify-center p-4"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.97, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.97, y: 8 }}
              className="bg-white rounded-2xl border border-[#E5E7EB] max-w-xl w-full p-7 space-y-6 shadow-2xl relative"
            >
              <button
                type="button"
                onClick={() => setSelectedReceipt(null)}
                className="absolute right-5 top-5 p-2 text-[#6B7280] hover:text-[#111827] rounded-xl hover:bg-[#F3F1EC] transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>

              <div className="text-center border-b border-[#E5E7EB] pb-5">
                <div className="w-11 h-11 bg-[#F0FDFA] border border-[#CCFBF1] text-[#0F766E] rounded-xl flex items-center justify-center mx-auto mb-3">
                  <ShieldCheck className="w-6 h-6" />
                </div>
                <span className="text-[11px] font-mono font-semibold text-[#0F766E] uppercase tracking-wider block">
                  {selectedReceipt.taxExemptionCode}
                </span>
                <h3 className="text-lg font-bold text-[#111827] mt-1">80G Medical Tax Exemption Certificate</h3>
                <p className="text-xs text-[#6B7280] mt-0.5">Certified Digital ERP Healthcare Contribution Receipt</p>
              </div>

              <div className="space-y-3 text-xs bg-[#FAF9F6] p-5 rounded-xl border border-[#E5E7EB]">
                <div className="flex justify-between border-b border-[#E5E7EB] pb-2">
                  <span className="text-[#6B7280]">Receipt ID</span>
                  <span className="font-mono font-semibold text-[#111827]">{selectedReceipt.receiptId}</span>
                </div>
                <div className="flex justify-between border-b border-[#E5E7EB] pb-2">
                  <span className="text-[#6B7280]">Supporter</span>
                  <span className="font-semibold text-[#111827]">{selectedReceipt.donorName}</span>
                </div>
                <div className="flex justify-between border-b border-[#E5E7EB] pb-2">
                  <span className="text-[#6B7280]">Patient Beneficiary</span>
                  <span className="font-semibold text-[#111827]">
                    {selectedReceipt.patientName} ({selectedReceipt.patientId})
                  </span>
                </div>
                <div className="flex justify-between border-b border-[#E5E7EB] pb-2">
                  <span className="text-[#6B7280]">Hospital Node</span>
                  <span className="font-semibold text-[#111827]">{selectedReceipt.hospitalName}</span>
                </div>
                <div className="flex justify-between border-b border-[#E5E7EB] pb-2">
                  <span className="text-[#6B7280]">Diagnostic Standard</span>
                  <span className="font-mono text-[#0F766E] font-semibold">
                    {selectedReceipt.disease} ({selectedReceipt.icdCode})
                  </span>
                </div>
                <div className="flex justify-between border-b border-[#E5E7EB] pb-2">
                  <span className="text-[#6B7280]">Ledger Hash</span>
                  <span className="font-mono text-[#4B5563] text-[11px] truncate max-w-[220px]">
                    {selectedReceipt.txHash}
                  </span>
                </div>
                <div className="flex justify-between pt-1 tabular-nums">
                  <span className="text-[#111827] font-bold">Contribution Amount</span>
                  <span className="text-sm font-bold text-[#059669]">
                    ₹{selectedReceipt.amountInr.toLocaleString()} ({selectedReceipt.amountEth})
                  </span>
                </div>
              </div>

              <div className="bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl p-4 flex items-center justify-between gap-4">
                <div className="space-y-1">
                  <span className="text-[10px] font-mono uppercase tracking-wider text-[#0F766E] font-semibold block">
                    QR-Verified 80G Certificate
                  </span>
                  <p className="text-[11px] text-[#64748B] leading-snug">
                    Scan QR code or open the public verification link to confirm Firestore &amp; transaction hash.
                  </p>
                  <Link
                    href={`/verify/${encodeURIComponent(selectedReceipt.receiptId)}`}
                    target="_blank"
                    className="text-[11px] font-semibold text-[#0F766E] hover:underline inline-flex items-center gap-1"
                  >
                    <span>Open /verify/{selectedReceipt.receiptId}</span>
                    <ExternalLink className="w-3 h-3" />
                  </Link>
                </div>
                <Image
                  src={`https://api.qrserver.com/v1/create-qr-code/?size=120x120&data=${encodeURIComponent(
                    `${typeof window !== "undefined" ? window.location.origin : ""}/verify/${encodeURIComponent(selectedReceipt.receiptId)}`
                  )}&color=0F766E`}
                  alt="80G Receipt Verification QR"
                  width={72}
                  height={72}
                  unoptimized
                  className="rounded-lg border border-[#E2E8F0] bg-white p-1 shrink-0"
                />
              </div>

              <div className="flex items-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => setSelectedReceipt(null)}
                  className="flex-1 py-3 bg-[#F3F1EC] hover:bg-[#E5E7EB] text-[#111827] text-xs font-semibold rounded-xl transition-colors cursor-pointer"
                >
                  Close
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="flex-1 py-3 bg-[#0F766E] hover:bg-[#115E59] text-white text-xs font-semibold rounded-xl shadow-sm transition-colors inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Printer className="w-4 h-4" />
                  <span>Print / Save PDF</span>
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
