'use client';

import React from 'react';
import { ArrowRight, CheckCircle2, Clock, Lock, ShieldCheck, Stethoscope } from 'lucide-react';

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
    label: 'Stage 01',
    shortTitle: 'Admission',
    percent: 30,
    title: 'Admission Deposit & ICU Lock',
    desc: 'Initial 30% tranche released to the hospital billing node once clinical admission and verification are confirmed.',
  },
  {
    step: 1,
    label: 'Stage 02',
    shortTitle: 'Surgery / Treatment',
    percent: 40,
    title: 'Surgical / Therapy Execution',
    desc: '40% tranche unlocked when the primary medical procedure or therapy cycle is initiated.',
  },
  {
    step: 2,
    label: 'Stage 03',
    shortTitle: 'Discharge',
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
      className="bg-white rounded-2xl border border-[#E5E7EB] shadow-xs p-5 sm:p-7 space-y-6"
    >
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#E5E7EB] pb-4">
        <div>
          <span className="text-[11px] font-mono uppercase tracking-widest text-[#0F766E] font-semibold block">
            Escrow &amp; Milestone Timeline
          </span>
          <h2 id="milestone-timeline-heading" className="text-lg sm:text-xl font-bold tracking-tight text-[#111827] mt-0.5">
            30% / 40% / 30% Release Breakdown
          </h2>
        </div>

        <span
          className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-mono font-semibold self-start sm:self-auto ${
            chainCampaignId
              ? 'bg-[#F0FDFA] text-[#0F766E] border border-[#99F6E4]'
              : 'bg-[#FAF9F6] text-[#6B7280] border border-[#E5E7EB]'
          }`}
        >
          <Lock className="w-3.5 h-3.5" />
          <span>{chainCampaignId ? `On-Chain Escrow #${chainCampaignId}` : 'Escrow Registration Pending'}</span>
        </span>
      </div>

      {/* Visual Horizontal 30 / 40 / 30 Breakdown Bar */}
      <div className="rounded-xl bg-[#FAF9F6] border border-[#E5E7EB] p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-[#6B7280]">
          <span className="uppercase tracking-wider font-semibold text-[#111827]">
            Tranche Flow
          </span>
          <span className="inline-flex items-center gap-1 text-[#0F766E]">
            <span>Admission (30%)</span>
            <ArrowRight className="w-3 h-3" />
            <span>Surgery (40%)</span>
            <ArrowRight className="w-3 h-3" />
            <span>Discharge (30%)</span>
          </span>
        </div>

        <div
          className="grid grid-cols-10 gap-1.5 h-3 rounded-full overflow-hidden"
          role="img"
          aria-label="30% admission, 40% surgery, 30% discharge escrow split"
        >
          <div
            className={`col-span-3 rounded-l-full transition-colors ${
              inferredSteps[0] ? 'bg-[#059669]' : 'bg-[#0F766E]/80'
            }`}
            title="Stage 1: 30% Admission"
          />
          <div
            className={`col-span-4 transition-colors ${
              inferredSteps[1] ? 'bg-[#059669]' : 'bg-[#0F766E]/45'
            }`}
            title="Stage 2: 40% Surgery / Treatment"
          />
          <div
            className={`col-span-3 rounded-r-full transition-colors ${
              inferredSteps[2] ? 'bg-[#059669]' : 'bg-[#0F766E]/20'
            }`}
            title="Stage 3: 30% Discharge"
          />
        </div>

        <div className="grid grid-cols-3 gap-2 text-[11px] font-mono tabular-nums">
          {STAGES.map((stage) => (
            <div key={stage.step} className="flex items-center gap-1.5 text-[#6B7280]">
              <span
                className={`w-2 h-2 rounded-full shrink-0 ${
                  inferredSteps[stage.step] ? 'bg-[#059669]' : 'bg-[#0F766E]'
                }`}
              />
              <span className="truncate">
                {stage.percent}% {stage.shortTitle}
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* Raised / Released / Remaining summary */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="rounded-xl bg-[#FAF9F6] border border-[#E5E7EB] p-4 shadow-2xs">
          <span className="text-[11px] font-mono uppercase tracking-wider text-[#6B7280] block">
            Total Raised
          </span>
          <p className="text-xl font-bold text-[#111827] tabular-nums mt-1">
            ₹{safeRaised.toLocaleString()}
          </p>
          <span className="text-[11px] text-[#6B7280] tabular-nums">
            Goal: ₹{Math.max(0, targetAmount || 0).toLocaleString()}
          </span>
        </div>

        <div className="rounded-xl bg-[#ECFDF5]/70 border border-[#A7F3D0] p-4 shadow-2xs">
          <span className="text-[11px] font-mono uppercase tracking-wider text-[#047857] block">
            Released to Hospital
          </span>
          <p className="text-xl font-bold text-[#059669] tabular-nums mt-1">
            {hasExplicitReleased ? `₹${safeReleased.toLocaleString()}` : '₹0'}
          </p>
          <span className="text-[11px] text-[#047857]">
            {hasExplicitReleased
              ? 'Verified milestone payouts'
              : 'Pending on-chain tranche sync'}
          </span>
        </div>

        <div className="rounded-xl bg-[#FAF9F6] border border-[#E5E7EB] p-4 shadow-2xs">
          <span className="text-[11px] font-mono uppercase tracking-wider text-[#6B7280] block">
            Remaining in Custody
          </span>
          <p className="text-xl font-bold text-[#111827] tabular-nums mt-1">
            ₹{remainingAmount.toLocaleString()}
          </p>
          <span className="text-[11px] text-[#6B7280]">
            {surgeryStatus ? `Clinical status: ${surgeryStatus}` : 'Awaiting next milestone'}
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
                  : 'bg-[#FAF9F6]/60 border-[#E5E7EB]'
              }`}
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <div className="flex items-center gap-3">
                  <span
                    className={`w-9 h-9 rounded-xl text-xs font-mono font-bold flex items-center justify-center shrink-0 tabular-nums shadow-2xs ${
                      isReleased
                        ? 'bg-[#059669] text-white'
                        : 'bg-[#F0FDFA] text-[#0F766E] border border-[#99F6E4]'
                    }`}
                  >
                    {stage.percent}%
                  </span>
                  <div>
                    <span className="text-[10px] font-mono uppercase tracking-wider text-[#6B7280] block">
                      {stage.label}
                    </span>
                    <h3 className="text-sm font-semibold text-[#111827]">{stage.title}</h3>
                  </div>
                </div>

                <div className="flex items-center gap-2.5 sm:text-right pl-12 sm:pl-0">
                  <span className="text-xs font-mono font-semibold text-[#111827] tabular-nums">
                    ≈ ₹{stageInr.toLocaleString()}
                  </span>
                  {isReleased ? (
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#ECFDF5] border border-[#A7F3D0] text-[#059669] text-[11px] font-mono font-semibold">
                      <CheckCircle2 className="w-3 h-3" />
                      Released
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white border border-[#E5E7EB] text-[#6B7280] text-[11px] font-mono font-medium">
                      <Clock className="w-3 h-3" />
                      {isVerified ? 'Locked' : 'Pending Audit'}
                    </span>
                  )}
                </div>
              </div>
              <p className="text-xs text-[#4B5563] mt-2.5 pl-12 leading-relaxed">{stage.desc}</p>
            </li>
          );
        })}
      </ol>

      {/* Treatment Updates Slot (for Member 4 treatmentUpdates field) */}
      <div className="border-t border-[#E5E7EB] pt-5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#111827]">
            <Stethoscope className="w-4 h-4 text-[#0F766E]" />
            <span>Hospital Treatment Updates</span>
          </div>
          <span className="text-[10px] font-mono uppercase tracking-wider text-[#6B7280]">
            Clinical Log
          </span>
        </div>

        {treatmentUpdates && treatmentUpdates.length > 0 ? (
          <div className="space-y-2.5">
            {treatmentUpdates.map((upd, idx) => (
              <div
                key={upd.id || idx}
                className="rounded-xl bg-[#FAF9F6] border border-[#E5E7EB] p-3.5 text-xs space-y-1"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-[#111827]">{upd.title}</span>
                  <span className="text-[11px] font-mono text-[#6B7280] tabular-nums">
                    {new Date(upd.timestamp).toLocaleDateString()}
                  </span>
                </div>
                <p className="text-[#4B5563] leading-relaxed">{upd.note}</p>
              </div>
            ))}
          </div>
        ) : (
          <div className="rounded-xl bg-[#FAF9F6] border border-dashed border-[#D1D5DB] p-4 text-xs text-[#6B7280] flex items-start gap-2.5">
            <ShieldCheck className="w-4 h-4 text-[#0F766E] shrink-0 mt-0.5" />
            <span className="leading-relaxed">
              {surgeryStatus
                ? `Current clinical status: ${surgeryStatus}. Detailed hospital milestone notes appear here as treating physicians log progress.`
                : 'No treatment updates posted yet. Hospital progress notes appear here after admission and milestone verification.'}
            </span>
          </div>
        )}
      </div>
    </section>
  );
}
