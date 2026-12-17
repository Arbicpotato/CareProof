'use client';

import React from 'react';
import { Heart, Link2, ShieldCheck, Users } from 'lucide-react';
import type { PublicDonor } from '@/lib/demoCampaigns';

interface DonorListProps {
  donors: PublicDonor[];
  loading?: boolean;
}

function formatPaymentBadge(donor: PublicDonor): {
  label: string;
  isEscrow: boolean;
} | null {
  const raw = (donor.paymentMethod || donor.paymentType || '').toLowerCase().trim();
  if (!raw) return null;
  if (raw === 'blockchain' || raw === 'web3' || raw === 'eth' || raw === 'wallet') {
    return { label: 'Web3 Escrow', isEscrow: true };
  }
  if (raw === 'upi' || raw === 'card' || raw === 'razorpay' || raw === 'netbanking') {
    return { label: 'Razorpay (Non-Escrow)', isEscrow: false };
  }
  return { label: raw.toUpperCase(), isEscrow: false };
}

function formatTimestamp(ts: string): string {
  const date = new Date(ts);
  if (Number.isNaN(date.getTime())) return 'Recently';
  return date.toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export default function DonorList({ donors, loading = false }: DonorListProps) {
  return (
    <section
      aria-labelledby="donor-list-heading"
      className="surface-card rounded-2xl p-5 sm:p-6 space-y-4"
    >
      <div className="flex items-center justify-between gap-3 border-b border-[#E2E8F0] pb-4">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-[#F0FDFA] border border-[#99F6E4] text-[#0F766E] flex items-center justify-center shrink-0">
            <Users className="w-4 h-4" />
          </div>
          <div>
            <h2 id="donor-list-heading" className="text-base font-bold text-[#0F172A]">
              Recent Supporters
            </h2>
            <p className="text-xs text-[#64748B]">
              Public donor ledger &middot; Private contact details are never shared
            </p>
          </div>
        </div>
        <span className="text-xs font-mono font-semibold text-[#0F766E] bg-[#F0FDFA] border border-[#CCFBF1] px-2.5 py-1 rounded-full tabular-nums">
          {donors.length} {donors.length === 1 ? 'donor' : 'donors'}
        </span>
      </div>

      {loading ? (
        <div className="space-y-3">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-14 rounded-xl bg-[#F8FAFC] animate-pulse border border-[#E2E8F0]" />
          ))}
        </div>
      ) : donors.length === 0 ? (
        <div className="rounded-xl bg-[#F8FAFC] border border-dashed border-[#CBD5E1] p-6 text-center space-y-1.5">
          <Heart className="w-5 h-5 text-[#0F766E] mx-auto" />
          <p className="text-sm font-semibold text-[#0F172A]">Be the first to support this campaign</p>
          <p className="text-xs text-[#64748B]">
            Your contribution name (or &ldquo;Anonymous&rdquo;) and amount will appear here transparently.
          </p>
        </div>
      ) : (
        <ul className="divide-y divide-[#E2E8F0]">
          {donors.map((donor, idx) => {
            const displayName = donor.name?.trim() || 'Anonymous';
            const badge = formatPaymentBadge(donor);

            return (
              <li
                key={donor.id || `${displayName}-${donor.timestamp}-${idx}`}
                className="py-3.5 first:pt-1 last:pb-1 flex items-center justify-between gap-3"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-9 h-9 rounded-full bg-[#F1F5F9] border border-[#E2E8F0] text-[#0F766E] font-semibold text-xs flex items-center justify-center shrink-0 uppercase">
                    {displayName.slice(0, 2)}
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-[#0F172A] truncate">
                        {displayName}
                      </span>
                      {badge && (
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium ${
                            badge.isEscrow
                              ? 'bg-[#F0FDFA] text-[#0F766E] border border-[#99F6E4]'
                              : 'bg-[#F8FAFC] text-[#475569] border border-[#E2E8F0]'
                          }`}
                        >
                          {badge.isEscrow ? (
                            <Link2 className="w-2.5 h-2.5" />
                          ) : (
                            <ShieldCheck className="w-2.5 h-2.5" />
                          )}
                          <span>{badge.label}</span>
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-[#64748B] mt-0.5">
                      {formatTimestamp(donor.timestamp)}
                    </p>
                  </div>
                </div>

                <div className="text-right shrink-0">
                  <span className="text-sm font-bold text-[#0F172A] tabular-nums">
                    ₹{(donor.amount || 0).toLocaleString()}
                  </span>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
