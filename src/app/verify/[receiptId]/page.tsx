'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { doc, getDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { MedicalReceipt } from '@/lib/db';
import { getEtherscanTxUrl } from '@/lib/web3Config';
import {
  ShieldCheck,
  AlertCircle,
  ExternalLink,
  ArrowLeft,
  Building2,
  FileCheck2,
  Printer,
  Loader2,
} from 'lucide-react';

export default function VerifyReceiptPage() {
  const params = useParams<{ receiptId: string }>();
  const receiptId = decodeURIComponent(params?.receiptId || '');

  const [receipt, setReceipt] = useState<MedicalReceipt | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    async function loadReceipt() {
      if (!receiptId) {
        setLoading(false);
        return;
      }
      try {
        const docSnap = await getDoc(doc(db, 'receipts', receiptId));
        if (docSnap.exists() && active) {
          setReceipt({ id: docSnap.id, ...(docSnap.data() as MedicalReceipt) });
        }
      } catch (err) {
        console.error('Receipt verification lookup failed:', err);
      } finally {
        if (active) setLoading(false);
      }
    }
    loadReceipt();
    return () => {
      active = false;
    };
  }, [receiptId]);

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-[#0F172A] flex flex-col">
      <header className="bg-white border-b border-[#E2E8F0] h-16 px-4 sm:px-8 flex items-center justify-between">
        <Link href="/" className="flex items-center gap-2.5">
          <svg className="w-7 h-7" viewBox="0 0 32 32" fill="none" aria-hidden="true">
            <rect width="32" height="32" rx="7" fill="#0F766E" />
            <path d="M16 8V24M8 16H24" stroke="#FFFFFF" strokeWidth="2.5" strokeLinecap="round" />
          </svg>
          <span className="text-base font-bold tracking-tight text-[#0F172A]">MediTrust</span>
        </Link>

        <Link
          href="/dashboard"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0F766E] hover:text-[#115E59]"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Clinical Console</span>
        </Link>
      </header>

      <main className="flex-1 max-w-2xl w-full mx-auto px-4 py-12">
        {loading ? (
          <div className="surface-card rounded-2xl p-12 text-center space-y-3">
            <Loader2 className="w-8 h-8 text-[#0F766E] animate-spin mx-auto" />
            <p className="text-xs font-mono text-[#64748B]">Verifying receipt in Firestore &amp; ledger...</p>
          </div>
        ) : !receipt ? (
          <div className="surface-card rounded-2xl p-10 text-center space-y-4">
            <div className="w-12 h-12 rounded-xl bg-rose-50 border border-rose-200 text-rose-600 flex items-center justify-center mx-auto">
              <AlertCircle className="w-6 h-6" />
            </div>
            <h1 className="text-lg font-bold text-[#0F172A]">Receipt Not Found</h1>
            <p className="text-xs text-[#64748B] max-w-md mx-auto">
              No 80G medical receipt matching <span className="font-mono font-semibold text-[#0F172A]">{receiptId}</span> was found in the MediTrust registry.
            </p>
            <Link
              href="/dashboard"
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#0F766E] text-white text-xs font-semibold"
            >
              Return to Console
            </Link>
          </div>
        ) : (
          <div className="surface-card rounded-2xl p-7 sm:p-8 space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#E2E8F0] pb-5">
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-xl bg-[#ECFDF5] border border-[#A7F3D0] text-[#059669] flex items-center justify-center shrink-0">
                  <ShieldCheck className="w-6 h-6" />
                </div>
                <div>
                  <span className="text-[11px] font-mono font-semibold text-[#059669] uppercase tracking-wider block">
                    QR-Verified 80G Certificate
                  </span>
                  <h1 className="text-lg font-bold text-[#0F172A]">{receipt.receiptId}</h1>
                </div>
              </div>
              <span className="text-xs font-mono font-semibold px-3 py-1 rounded-full bg-[#F0FDFA] text-[#0F766E] border border-[#CCFBF1] self-start sm:self-center">
                {receipt.taxExemptionCode}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <div className="bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl p-4 space-y-1">
                <span className="text-[10px] font-mono uppercase text-[#64748B]">Donor / Supporter</span>
                <p className="text-sm font-semibold text-[#0F172A]">{receipt.donorName}</p>
                <p className="text-[11px] font-mono text-[#0F766E] uppercase">{receipt.paymentMethod}</p>
              </div>
              <div className="bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl p-4 space-y-1">
                <span className="text-[10px] font-mono uppercase text-[#64748B]">Contribution Settled</span>
                <p className="text-sm font-bold text-[#059669] tabular-nums">
                  ₹{receipt.amountInr.toLocaleString()} ({receipt.amountEth})
                </p>
                <p className="text-[11px] text-[#64748B]">{new Date(receipt.timestamp).toLocaleString()}</p>
              </div>
            </div>

            <div className="space-y-3 text-xs bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl p-5">
              <div className="flex justify-between border-b border-[#E2E8F0] pb-2">
                <span className="text-[#64748B]">Patient Beneficiary</span>
                <span className="font-semibold text-[#0F172A]">
                  {receipt.patientName} ({receipt.patientId})
                </span>
              </div>
              <div className="flex justify-between border-b border-[#E2E8F0] pb-2 items-center">
                <span className="text-[#64748B] inline-flex items-center gap-1">
                  <Building2 className="w-3.5 h-3.5" />
                  Hospital Billing Node
                </span>
                <span className="font-semibold text-[#0F172A]">{receipt.hospitalName}</span>
              </div>
              <div className="flex justify-between border-b border-[#E2E8F0] pb-2 items-center">
                <span className="text-[#64748B] inline-flex items-center gap-1">
                  <FileCheck2 className="w-3.5 h-3.5" />
                  ICD-10 Standard
                </span>
                <span className="font-mono font-semibold text-[#0F766E]">
                  {receipt.disease} ({receipt.icdCode})
                </span>
              </div>
              <div className="flex justify-between items-center pt-1">
                <span className="text-[#64748B]">On-Chain / Ledger Hash</span>
                <a
                  href={getEtherscanTxUrl(receipt.txHash)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-mono text-[#0F766E] hover:underline inline-flex items-center gap-1 truncate max-w-[240px]"
                >
                  <span className="truncate">{receipt.txHash}</span>
                  <ExternalLink className="w-3 h-3 shrink-0" />
                </a>
              </div>
            </div>

            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => window.print()}
                className="flex-1 py-2.5 bg-[#0F766E] hover:bg-[#115E59] text-white rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <Printer className="w-4 h-4" />
                <span>Print Verified Certificate</span>
              </button>
              <Link
                href="/dashboard"
                className="px-5 py-2.5 bg-[#F1F5F9] hover:bg-[#E2E8F0] text-[#0F172A] rounded-xl text-xs font-semibold"
              >
                Console
              </Link>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
