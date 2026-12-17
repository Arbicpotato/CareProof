'use client';

import React from 'react';
import { CheckCircle2, Clock, Lock, ShieldCheck, Stethoscope } from 'lucide-react';

export interface TreatmentUpdateItem {
  id?: string;
  title: string;
  note: string;
  timestamp: string;
}

interface MilestoneTimelineProps {
  raisedAmount: number;
  targetAmount: number;
  releasedAmount?: number;
  isVerified: boolean;
  chainCampaignId?: number;
  surgeryStatus?: 'Scheduled' | 'In Progress' | 'Completed';
  releasedSteps?: boolean[]; // [step0, step1, step2] optional from Member 3
  treatmentUpdates?: TreatmentUpdateItem[]; // optional from Member 4
}

const STAGES = [
  {
    step: 0,
    label: 'Stage 1',
    percent: 30,
    title: 'Admission Deposit & ICU Lock',
    desc: 'Initial 30% tranche released to the hospital billing node once clinical admission and verification are confirmed.',
  },
  {
    step: 1,
    label: 'Stage 2',
    percent: 40,
    title: 'Surgical / Therapy Execution',
    desc: '40% tranche unlocked when the primary medical procedure or therapy cycle is initiated.',
  },
  {
    step: 2,
    label: 'Stage 3',
    percent: 30,
    title: 'Post-Op & Discharge Settlement',
    desc: 'Final 30% tranche settled upon post-operative recovery and hospital discharge summary.',
  },
];

export default function MilestoneTimeline({
  raisedAmount,
  targetAmount,
  releasedAmount,
  isVerified,
  chainCampaignId,
  surgeryStatus,
  releasedSteps,
  treatmentUpdates,
}: MilestoneTimelineProps) {
  const safeRaised = Math.max(0, raisedAmount || 0);
  const hasExplicitReleased = typeof releasedAmount === 'number' && Number.isFinite(releasedAmount);
  const safeReleased = hasExplicitReleased ? Math.min(safeRaised, Math.max(0, releasedAmount!)) : 0;
  const remainingAmount = Math.max(0, safeRaised - safeReleased);

  const inferredSteps = releasedSteps ?? [
    hasExplicitReleased && safeReleased >= Math.round(safeRaised * 0.25) && safeReleased > 0,
    hasExplicitReleased && safeReleased >= Math.round(safeRaised * 0.65) && safeReleased > 0,
    hasExplicitReleased && safeReleased >= Math.round(safeRaised * 0.95) && safeReleased > 0,
  ];

  return (
    <section
      aria-labelledby="milestone-timeline-heading"
      className="surface-card rounded-2xl p-5 sm:p-6 space-y-6"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#E2E8F0] pb-4">
        <div>
          <span className="text-[11px] font-mono uppercase tracking-widest text-[#0F766E] font-semibold block">
            Escrow &amp; Milestone Timeline
          </span>
          <h2 id="milestone-timeline-heading" className="text-lg font-bold text-[#0F172A] mt-0.5">
            30% / 40% / 30% Release Breakdown
          </h2>
        </div>

        <span
          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium self-start sm:self-auto ${
            chainCampaignId
              ? 'bg-[#F0FDFA] text-[#0F766E] border border-[#99F6E4]'
              : 'bg-[#F8FAFC] text-[#475569] border border-[#E2E8F0]'
          }`}
        >
          <Lock className="w-3.5 h-3.5" />
          <span>{chainCampaignId ? `On-Chain Escrow #${chainCampaignId}` : 'Escrow Registration Pending'}</span>
        </span>
      </div>

      {/* Raised / Released / Remaining summary */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] p-4">
          <span className="text-[11px] font-mono uppercase tracking-wider text-[#64748B] block">
            Total Raised
          </span>
          <p className="text-lg font-bold text-[#0F172A] tabular-nums mt-1">
            ₹{safeRaised.toLocaleString()}
          </p>
          <span className="text-[11px] text-[#64748B]">
            Goal: ₹{Math.max(0, targetAmount || 0).toLocaleString()}
          </span>
        </div>

        <div className="rounded-xl bg-[#ECFDF5]/60 border border-[#A7F3D0] p-4">
          <span className="text-[11px] font-mono uppercase tracking-wider text-[#047857] block">
            Released to Hospital
          </span>
          <p className="text-lg font-bold text-[#059669] tabular-nums mt-1">
            {hasExplicitReleased ? `₹${safeReleased.toLocaleString()}` : '₹0 (Pending Sync)'}
          </p>
          <span className="text-[11px] text-[#047857]">
            {hasExplicitReleased
              ? 'Verified milestone payouts'
              : 'Synced when on-chain tranche is released'}
          </span>
        </div>

        <div className="rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] p-4">
          <span className="text-[11px] font-mono uppercase tracking-wider text-[#64748B] block">
            Remaining in Custody
          </span>
          <p className="text-lg font-bold text-[#0F172A] tabular-nums mt-1">
            ₹{remainingAmount.toLocaleString()}
          </p>
          <span className="text-[11px] text-[#64748B]">
            {surgeryStatus ? `Treatment: ${surgeryStatus}` : 'Awaiting next milestone'}
          </span>
        </div>
      </div>

      {/* 3-Stage Milestone Steps */}
      <ol className="space-y-3" aria-label="Three-stage milestone release schedule">
        {STAGES.map((stage) => {
          const isReleased = Boolean(inferredSteps[stage.step]);
          const stageInr = Math.round((safeRaised * stage.percent) / 100);

          return (
            <li
              key={stage.step}
              className={`rounded-xl border p-4 transition-colors ${
                isReleased
                  ? 'bg-[#ECFDF5]/50 border-[#A7F3D0]'
                  : 'bg-white border-[#E2E8F0]'
              }`}
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <span
                    className={`w-7 h-7 rounded-lg text-xs font-mono font-bold flex items-center justify-center shrink-0 ${
                      isReleased
                        ? 'bg-[#059669] text-white'
                        : 'bg-[#F1F5F9] text-[#0F766E] border border-[#E2E8F0]'
                    }`}
                  >
                    {stage.percent}%
                  </span>
                  <div>
                    <span className="text-[10px] font-mono uppercase tracking-wider text-[#64748B] block">
                      {stage.label}
                    </span>
                    <h3 className="text-sm font-semibold text-[#0F172A]">{stage.title}</h3>
                  </div>
                </div>

                <div className="flex items-center gap-3 sm:text-right pl-9 sm:pl-0">
                  <span className="text-xs font-mono font-semibold text-[#0F172A] tabular-nums">
                    ≈ ₹{stageInr.toLocaleString()}
                  </span>
                  {isReleased ? (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#ECFDF5] border border-[#A7F3D0] text-[#059669] text-[11px] font-semibold">
                      <CheckCircle2 className="w-3 h-3" />
                      Released
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#F8FAFC] border border-[#E2E8F0] text-[#64748B] text-[11px] font-medium">
                      <Clock className="w-3 h-3" />
                      {isVerified ? 'Locked Until Milestone' : 'Awaiting Verification'}
                    </span>
                  )}
                </div>
              </div>
              <p className="text-xs text-[#475569] mt-2 pl-9 leading-relaxed">{stage.desc}</p>
            </li>
          );
        })}
      </ol>

      {/* Treatment Updates Slot (for Member 4 treatmentUpdates field) */}
      <div className="border-t border-[#E2E8F0] pt-4 space-y-3">
        <div className="flex items-center gap-2 text-xs font-semibold text-[#0F172A]">
          <Stethoscope className="w-4 h-4 text-[#0F766E]" />
          <span>Hospital Treatment Updates</span>
        </div>

        {treatmentUpdates && treatmentUpdates.length > 0 ? (
          <div className="space-y-2.5">
            {treatmentUpdates.map((upd, idx) => (
              <div
                key={upd.id || idx}
                className="rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] p-3.5 text-xs space-y-1"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-[#0F172A]">{upd.title}</span>
                  <span className="text-[11px] font-mono text-[#64748B]">
                    {new Date(upd.timestamp).toLocaleDateString()}
                  </span>
                </div>
                <p className="text-[#475569] leading-relaxed">{upd.note}</p>
              </div>
            ))}
          </div>
        ) : (
          <div className="rounded-xl bg-[#F8FAFC] border border-dashed border-[#CBD5E1] p-3.5 text-xs text-[#64748B] flex items-start gap-2.5">
            <ShieldCheck className="w-4 h-4 text-[#0F766E] shrink-0 mt-0.5" />
            <span>
              {surgeryStatus
                ? `Current clinical status: ${surgeryStatus}. Detailed hospital milestone notes will appear here as treating physicians log progress.`
                : 'No treatment updates posted yet. Hospital progress notes appear here after admission and milestone verification.'}
            </span>
          </div>
        )}
      </div>
    </section>
  );
}
