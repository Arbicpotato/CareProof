'use client';

import React, { useEffect, useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { collection, doc, onSnapshot, query, where } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { DEMO_CAMPAIGNS, DEMO_DONORS, type PublicCampaign, type PublicDonor } from '@/lib/demoCampaigns';
import CampaignQrCode from '@/components/campaign/CampaignQrCode';
import MilestoneTimeline from '@/components/campaign/MilestoneTimeline';
import DonorList from '@/components/campaign/DonorList';
import GuestDonateModal from '@/components/campaign/GuestDonateModal';
import {
  ArrowLeft,
  Building2,
  CalendarClock,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  HeartHandshake,
  Info,
  Lock,
  MessageCircle,
  QrCode,
  ShieldAlert,
  ShieldCheck,
  Stethoscope,
} from 'lucide-react';

interface CampaignPublicViewProps {
  campaignId: string;
}

const emptySubscribe = () => () => {};

export default function CampaignPublicView({ campaignId }: CampaignPublicViewProps) {
  const [campaign, setCampaign] = useState<PublicCampaign | null>(null);
  const [donors, setDonors] = useState<PublicDonor[]>([]);
  const [loading, setLoading] = useState(true);
  const [donorsLoading, setDonorsLoading] = useState(true);
  const [copied, setCopied] = useState(false);
  const [isDonateOpen, setIsDonateOpen] = useState(false);

  const origin = useSyncExternalStore(
    emptySubscribe,
    () => window.location.origin,
    () => 'https://meditrust.app'
  );
  const publicUrl = `${origin}/campaign/${encodeURIComponent(campaignId)}`;

  useEffect(() => {
    const demoMatch = DEMO_CAMPAIGNS.find((c) => c.id === campaignId);

    const unsubCampaign = onSnapshot(
      doc(db, 'campaigns', campaignId),
      (snap) => {
        if (snap.exists()) {
          // Strip private phone/document fields explicitly before storing in client state
          const raw = snap.data() as Record<string, unknown>;
          const safeCampaign: PublicCampaign = {
            id: snap.id,
            patientName: String(raw.patientName || 'Patient'),
            title: String(raw.title || 'Medical Crowdfunding Appeal'),
            disease: String(raw.disease || 'Medical Treatment'),
            hospitalName: String(raw.hospitalName || 'Partner Hospital'),
            targetAmount: Number(raw.targetAmount || 0),
            raisedAmount: Number(raw.raisedAmount || 0),
            story: String(raw.story || ''),
            daysLeft: Number(raw.daysLeft ?? 0),
            isHospitalVerified: Boolean(raw.isHospitalVerified),
            hasDocument: Boolean(raw.hasDocument),
            hasAIStory: Boolean(raw.hasAIStory),
            createdAt: String(raw.createdAt || ''),
            chainCampaignId: typeof raw.chainCampaignId === 'number' ? raw.chainCampaignId : undefined,
            icdCode: typeof raw.icdCode === 'string' ? raw.icdCode : undefined,
            aiTrustScore: typeof raw.aiTrustScore === 'number' ? raw.aiTrustScore : undefined,
            surgeryStatus:
              raw.surgeryStatus === 'Scheduled' ||
              raw.surgeryStatus === 'In Progress' ||
              raw.surgeryStatus === 'Completed'
                ? raw.surgeryStatus
                : undefined,
            expenseBreakdown:
              raw.expenseBreakdown && typeof raw.expenseBreakdown === 'object'
                ? (raw.expenseBreakdown as PublicCampaign['expenseBreakdown'])
                : undefined,
            coverImage: typeof raw.coverImage === 'string' ? raw.coverImage : undefined,
            imageUrl: typeof raw.imageUrl === 'string' ? raw.imageUrl : undefined,
            verificationStatus:
              raw.verificationStatus === 'verified' ||
              raw.verificationStatus === 'pending' ||
              raw.verificationStatus === 'rejected'
                ? raw.verificationStatus
                : undefined,
            releasedAmount: typeof raw.releasedAmount === 'number' ? raw.releasedAmount : undefined,
            treatmentUpdates: Array.isArray(raw.treatmentUpdates)
              ? (raw.treatmentUpdates as PublicCampaign['treatmentUpdates'])
              : undefined,
          };
          setCampaign(safeCampaign);
        } else {
          setCampaign(demoMatch || null);
        }
        setLoading(false);
      },
      () => {
        setCampaign(demoMatch || null);
        setLoading(false);
      }
    );

    const unsubDonors = onSnapshot(
      query(collection(db, 'donors'), where('campaignId', '==', campaignId)),
      (snap) => {
        const list: PublicDonor[] = snap.docs.map((d) => {
          const data = d.data() as Record<string, unknown>;
          return {
            id: d.id,
            name: typeof data.name === 'string' && data.name.trim() ? data.name : 'Anonymous',
            amount: Number(data.amount || 0),
            campaignId: String(data.campaignId || campaignId),
            campaignTitle: String(data.campaignTitle || ''),
            timestamp: String(data.timestamp || ''),
            paymentMethod:
              typeof data.paymentMethod === 'string'
                ? (data.paymentMethod as PublicDonor['paymentMethod'])
                : undefined,
            paymentType: typeof data.paymentType === 'string' ? data.paymentType : undefined,
          };
        });
        list.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
        if (list.length === 0 && demoMatch) {
          setDonors(DEMO_DONORS[campaignId] || []);
        } else {
          setDonors(list);
        }
        setDonorsLoading(false);
      },
      () => {
        if (demoMatch) {
          setDonors(DEMO_DONORS[campaignId] || []);
        }
        setDonorsLoading(false);
      }
    );

    return () => {
      unsubCampaign();
      unsubDonors();
    };
  }, [campaignId]);

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(publicUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2200);
    } catch {
      setCopied(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[#FAF9F6] flex flex-col">
        <header className="bg-white border-b border-[#E5E7EB] h-16 px-4 sm:px-8 flex items-center justify-between">
          <Link href="/" className="flex items-center gap-2.5">
            <svg className="w-7 h-7" viewBox="0 0 32 32" fill="none" aria-hidden="true">
              <rect width="32" height="32" rx="7" fill="#0F766E" />
              <path d="M16 8V24M8 16H24" stroke="#FFFFFF" strokeWidth="2.5" strokeLinecap="round" />
            </svg>
            <span className="text-base font-bold tracking-tight text-[#111827]">MediTrust</span>
          </Link>
        </header>
        <main className="max-w-6xl w-full mx-auto px-4 sm:px-6 py-8 space-y-6">
          <div className="h-64 rounded-2xl bg-white border border-[#E5E7EB] animate-pulse" />
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-8 h-96 rounded-2xl bg-white border border-[#E5E7EB] animate-pulse" />
            <div className="lg:col-span-4 h-96 rounded-2xl bg-white border border-[#E5E7EB] animate-pulse" />
          </div>
        </main>
      </div>
    );
  }

  if (!campaign) {
    return (
      <div className="min-h-screen bg-[#FAF9F6] text-[#111827] flex flex-col">
        <header className="bg-white border-b border-[#E5E7EB] h-16 px-4 sm:px-8 flex items-center justify-between">
          <Link href="/" className="flex items-center gap-2.5">
            <svg className="w-7 h-7" viewBox="0 0 32 32" fill="none" aria-hidden="true">
              <rect width="32" height="32" rx="7" fill="#0F766E" />
              <path d="M16 8V24M8 16H24" stroke="#FFFFFF" strokeWidth="2.5" strokeLinecap="round" />
            </svg>
            <span className="text-base font-bold tracking-tight text-[#111827]">MediTrust</span>
          </Link>
        </header>
        <main className="flex-1 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-[#E5E7EB] shadow-xs p-8 max-w-md w-full text-center space-y-4">
            <div className="w-12 h-12 rounded-xl bg-amber-50 border border-amber-200 text-amber-600 flex items-center justify-center mx-auto">
              <ShieldAlert className="w-6 h-6" />
            </div>
            <h1 className="text-xl font-bold tracking-tight text-[#111827]">Campaign Not Found</h1>
            <p className="text-sm text-[#6B7280] leading-relaxed">
              We couldn&apos;t locate a public campaign matching ID{' '}
              <span className="font-mono text-[#111827] break-all">{campaignId}</span>.
            </p>
            <Link
              href="/"
              className="inline-flex min-h-[44px] items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#0F766E] hover:bg-[#115E59] text-white text-sm font-semibold transition-colors shadow-xs"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Browse Active Campaigns</span>
            </Link>
          </div>
        </main>
      </div>
    );
  }

  const isVerified =
    campaign.verificationStatus === 'verified' ||
    (campaign.verificationStatus !== 'pending' &&
      campaign.verificationStatus !== 'rejected' &&
      campaign.isHospitalVerified);

  const safeTarget = Math.max(1, campaign.targetAmount || 1);
  const safeRaised = Math.max(0, campaign.raisedAmount || 0);
  const pct = Math.min(100, Math.round((safeRaised / safeTarget) * 100));
  const coverSrc = campaign.coverImage || campaign.imageUrl;

  const whatsappText = `Support ${campaign.title} at ${campaign.hospitalName} on MediTrust: ${publicUrl}`;
  const whatsappUrl = `https://wa.me/?text=${encodeURIComponent(whatsappText)}`;

  return (
    <div className="min-h-screen bg-[#FAF9F6] text-[#111827] flex flex-col overflow-x-hidden pb-24 md:pb-12">
      {/* Header */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-[#E5E7EB]">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <Link href="/" className="flex items-center gap-2 shrink-0">
              <svg className="w-7 h-7" viewBox="0 0 32 32" fill="none" aria-hidden="true">
                <rect width="32" height="32" rx="7" fill="#0F766E" />
                <path d="M16 8V24M8 16H24" stroke="#FFFFFF" strokeWidth="2.5" strokeLinecap="round" />
              </svg>
              <span className="text-base font-bold tracking-tight text-[#111827]">MediTrust</span>
            </Link>
            <span className="hidden sm:inline text-[#D1D5DB]">/</span>
            <Link
              href="/#cases"
              className="hidden sm:inline-flex items-center gap-1 text-xs font-medium text-[#6B7280] hover:text-[#111827] truncate transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>All Campaigns</span>
            </Link>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <Link
              href={`/login?redirect=${encodeURIComponent(`/campaign/${campaignId}`)}`}
              className="min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-medium text-[#374151] hover:text-[#111827] hover:bg-[#F3F1EC] inline-flex items-center transition-colors"
            >
              Sign in
            </Link>
            <button
              type="button"
              onClick={() => setIsDonateOpen(true)}
              className="hidden sm:inline-flex min-h-[40px] px-4 py-2 rounded-xl bg-[#0F766E] hover:bg-[#115E59] text-white text-xs font-semibold items-center gap-1.5 transition-colors cursor-pointer shadow-2xs"
            >
              <HeartHandshake className="w-3.5 h-3.5" />
              <span>Donate Now</span>
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-6 sm:py-10 space-y-6">
        {/* Back link on mobile */}
        <div className="sm:hidden">
          <Link
            href="/#cases"
            className="inline-flex min-h-[44px] items-center gap-1.5 text-xs font-semibold text-[#0F766E]"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to all campaigns</span>
          </Link>
        </div>

        {/* Demo notice if fallback */}
        {campaign.isDemo && (
          <div className="rounded-2xl bg-[#F0FDFA] border border-[#99F6E4] px-4 py-3 text-xs text-[#0F766E] flex items-start gap-2.5 shadow-2xs">
            <Info className="w-4 h-4 shrink-0 mt-0.5" />
            <span className="leading-relaxed">
              <strong>Demo Showcase Appeal:</strong> Showing a sample patient record for demonstration because no matching live Firestore campaign was found.
            </span>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-start">
          {/* Left Primary Content */}
          <div className="lg:col-span-8 space-y-6 min-w-0">
            {/* Cover + Title Card */}
            <article className="bg-white rounded-2xl border border-[#E5E7EB] shadow-xs overflow-hidden">
              {coverSrc ? (
                <div className="relative aspect-[16/9] sm:h-72 w-full bg-[#111827]">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={coverSrc}
                    alt={`${campaign.title} cover`}
                    className="w-full h-full object-cover"
                  />
                </div>
              ) : (
                <div className="relative bg-gradient-to-br from-[#0F766E] via-[#115E59] to-[#0B1120] p-6 sm:p-8 text-white">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/15 backdrop-blur-xs text-xs font-medium">
                      <Stethoscope className="w-3.5 h-3.5" />
                      <span>{campaign.disease}</span>
                    </span>
                    {campaign.icdCode && (
                      <span className="text-[11px] font-mono px-2.5 py-1 rounded-full bg-black/25 border border-white/15 text-teal-100">
                        {campaign.icdCode}
                      </span>
                    )}
                  </div>
                  <div className="mt-7 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                    <div className="space-y-1 min-w-0">
                      <p className="text-[11px] font-mono uppercase tracking-widest text-teal-200">
                        Patient Beneficiary
                      </p>
                      <p className="text-xl sm:text-2xl font-bold tracking-tight truncate">
                        {campaign.patientName}
                      </p>
                    </div>
                    <div className="inline-flex items-center gap-2 text-xs text-teal-50 bg-white/10 border border-white/15 px-3 py-1.5 rounded-xl self-start sm:self-auto shrink-0">
                      <Building2 className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate max-w-[260px]">{campaign.hospitalName}</span>
                    </div>
                  </div>
                </div>
              )}

              <div className="p-5 sm:p-7 space-y-6">
                {/* Verification & Status Badges */}
                <div className="flex flex-wrap items-center gap-2">
                  {isVerified ? (
                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#ECFDF5] border border-[#A7F3D0] text-[#059669] text-xs font-semibold shadow-2xs">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>Hospital Verified</span>
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-50 border border-amber-200 text-amber-800 text-xs font-semibold">
                      <Clock className="w-3.5 h-3.5 text-amber-600" />
                      <span>Pending Audit</span>
                    </span>
                  )}

                  {campaign.surgeryStatus && (
                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#FAF9F6] border border-[#E5E7EB] text-[#374151] text-xs font-medium">
                      <span>Treatment: {campaign.surgeryStatus}</span>
                    </span>
                  )}

                  {campaign.aiTrustScore ? (
                    <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-[#F0FDFA] border border-[#99F6E4] text-[#0F766E] text-xs font-mono font-semibold tabular-nums">
                      {campaign.aiTrustScore}% Audit Score
                    </span>
                  ) : null}
                </div>

                <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#111827] leading-snug break-words">
                  {campaign.title}
                </h1>

                {/* Hospital / Treatment Summary */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 rounded-2xl bg-[#FAF9F6] border border-[#E5E7EB] p-4 text-xs">
                  <div className="space-y-1 min-w-0">
                    <span className="text-[10px] font-mono uppercase tracking-wider text-[#6B7280] block">
                      Treating Hospital
                    </span>
                    <p className="font-semibold text-[#111827] flex items-start gap-1.5 break-words">
                      <Building2 className="w-3.5 h-3.5 text-[#0F766E] shrink-0 mt-0.5" />
                      <span>{campaign.hospitalName}</span>
                    </p>
                  </div>
                  <div className="space-y-1 min-w-0">
                    <span className="text-[10px] font-mono uppercase tracking-wider text-[#6B7280] block">
                      Diagnosis / Condition
                    </span>
                    <p className="font-semibold text-[#111827] break-words">
                      {campaign.disease}
                      {campaign.icdCode ? ` (${campaign.icdCode})` : ''}
                    </p>
                  </div>
                  <div className="space-y-1">
                    <span className="text-[10px] font-mono uppercase tracking-wider text-[#6B7280] block">
                      Timeline Window
                    </span>
                    <p className="font-semibold text-[#111827] flex items-center gap-1.5 tabular-nums">
                      <CalendarClock className="w-3.5 h-3.5 text-[#0F766E] shrink-0" />
                      <span>{campaign.daysLeft} days remaining</span>
                    </p>
                  </div>
                </div>

                {/* Patient Story (never exposes phone numbers or medical docs) */}
                <div className="space-y-2.5 pt-1">
                  <h2 className="text-base font-bold tracking-tight text-[#111827]">
                    Patient Story &amp; Treatment Plan
                  </h2>
                  <p className="text-sm text-[#374151] leading-relaxed whitespace-pre-line break-words">
                    {campaign.story || 'Clinical intake summary and patient story will appear here.'}
                  </p>
                </div>

                {/* Cost Allocation Breakdown if available */}
                {campaign.expenseBreakdown && (
                  <div className="border-t border-[#E5E7EB] pt-5 space-y-3">
                    <h3 className="text-[11px] font-mono uppercase tracking-wider text-[#6B7280] font-semibold">
                      Estimated Treatment Cost Allocation
                    </h3>
                    <div className="grid grid-cols-3 gap-2.5 text-xs">
                      <div className="rounded-xl bg-[#FAF9F6] border border-[#E5E7EB] p-3">
                        <span className="text-[#6B7280] block">Surgery / Care</span>
                        <span className="text-sm font-bold text-[#111827] tabular-nums mt-0.5 block">
                          {campaign.expenseBreakdown.surgery}%
                        </span>
                      </div>
                      <div className="rounded-xl bg-[#FAF9F6] border border-[#E5E7EB] p-3">
                        <span className="text-[#6B7280] block">Medicines</span>
                        <span className="text-sm font-bold text-[#111827] tabular-nums mt-0.5 block">
                          {campaign.expenseBreakdown.medicines}%
                        </span>
                      </div>
                      <div className="rounded-xl bg-[#FAF9F6] border border-[#E5E7EB] p-3">
                        <span className="text-[#6B7280] block">ICU &amp; Ward</span>
                        <span className="text-sm font-bold text-[#111827] tabular-nums mt-0.5 block">
                          {campaign.expenseBreakdown.icu}%
                        </span>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </article>

            {/* Honest Milestone Escrow Notice */}
            <section
              aria-label="Milestone Escrow Disclosure"
              className="rounded-2xl border border-[#99F6E4] bg-[#F0FDFA] p-5 sm:p-6 space-y-3 shadow-2xs"
            >
              <div className="flex items-center gap-2 text-sm font-bold text-[#0F766E]">
                <Lock className="w-4 h-4 shrink-0" />
                <span>How Milestone Escrow Protects Your Contribution</span>
              </div>
              <ul className="text-xs text-[#134E4A] space-y-2 leading-relaxed list-disc pl-5">
                <li>
                  <strong>Web3 Wallet Donations:</strong> Held by the MediTrust smart contract and released to the hospital in three verified stages (<strong>30%</strong> admission, <strong>40%</strong> surgery/therapy, <strong>30%</strong> post-op discharge).
                </li>
                <li>
                  <strong>Razorpay Payments (UPI / Card / NetBanking):</strong> Processed directly via Razorpay and <strong>NOT held by the smart contract</strong>.
                </li>
                <li>
                  <strong>Tax Receipts:</strong> Any 80G tax receipt displayed or downloaded is a <strong>sample</strong> certificate unless issued by a registered organisation.
                </li>
              </ul>
            </section>

            {/* Milestone Timeline Section */}
            <MilestoneTimeline
              raisedAmount={safeRaised}
              targetAmount={safeTarget}
              releasedAmount={campaign.releasedAmount}
              isVerified={isVerified}
              chainCampaignId={campaign.chainCampaignId}
              surgeryStatus={campaign.surgeryStatus}
              treatmentUpdates={campaign.treatmentUpdates}
            />

            {/* Donor List */}
            <DonorList donors={donors} loading={donorsLoading} />
          </div>

          {/* Right Sticky Funding & Share Sidebar */}
          <aside className="lg:col-span-4 space-y-6 lg:sticky lg:top-24 min-w-0">
            {/* Funding Progress + Primary Donate CTA */}
            <div className="bg-white rounded-2xl border border-[#E5E7EB] shadow-xs p-5 sm:p-6 space-y-5">
              <div className="space-y-2.5">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-2xl sm:text-3xl font-bold tracking-tight text-[#111827] tabular-nums">
                    ₹{safeRaised.toLocaleString()}
                  </span>
                  <span className="px-2.5 py-0.5 rounded-full bg-[#F0FDFA] border border-[#99F6E4] text-xs font-mono font-semibold text-[#0F766E] tabular-nums">
                    {pct}% funded
                  </span>
                </div>
                <p className="text-xs text-[#6B7280] tabular-nums">
                  raised of ₹{safeTarget.toLocaleString()} medical goal
                </p>
                <div
                  className="w-full h-2.5 rounded-full bg-[#F3F1EC] overflow-hidden"
                  role="progressbar"
                  aria-valuenow={pct}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-label="Campaign funding progress"
                >
                  <div
                    className="h-full rounded-full bg-[#0F766E] transition-all duration-300"
                    style={{ width: `${pct}%` }}
                  />
                </div>
                <div className="flex items-center justify-between text-xs text-[#6B7280] pt-1 tabular-nums">
                  <span>{donors.length} supporters</span>
                  <span>{campaign.daysLeft} days left</span>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setIsDonateOpen(true)}
                className="w-full min-h-[48px] px-5 py-3 rounded-xl bg-[#0F766E] hover:bg-[#115E59] text-white text-sm font-semibold shadow-xs transition-colors flex items-center justify-center gap-2 cursor-pointer"
              >
                <HeartHandshake className="w-4 h-4" />
                <span>Donate Without Logging In</span>
              </button>

              <div className="rounded-xl bg-[#FAF9F6] border border-[#E5E7EB] p-3 text-[11px] text-[#6B7280] leading-relaxed space-y-1">
                <p className="flex items-center gap-1.5 font-semibold text-[#111827]">
                  <ShieldCheck className="w-3.5 h-3.5 text-[#0F766E] shrink-0" />
                  <span>Escrow &amp; Privacy Summary</span>
                </p>
                <p>
                  Web3 wallet donations lock in 30/40/30 escrow. Razorpay payments are not smart-contract held. Sample 80G receipts only.
                </p>
              </div>
            </div>

            {/* Share & QR Card */}
            <div className="bg-white rounded-2xl border border-[#E5E7EB] shadow-xs p-5 sm:p-6 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sm font-bold text-[#111827]">
                  <QrCode className="w-4 h-4 text-[#0F766E]" />
                  <span>Share Campaign</span>
                </div>
                <span className="text-[10px] font-mono uppercase tracking-wider text-[#6B7280]">
                  Public Link
                </span>
              </div>
              <p className="text-xs text-[#6B7280] leading-relaxed">
                Scan or share this verified public URL to help reach the medical goal faster.
              </p>

              <div className="flex justify-center py-1">
                <CampaignQrCode
                  url={publicUrl}
                  label={`QR code to open ${campaign.title}`}
                />
              </div>

              <div className="space-y-2.5">
                <button
                  type="button"
                  onClick={handleCopyLink}
                  className="w-full min-h-[44px] px-4 py-2.5 rounded-xl border border-[#E5E7EB] bg-[#FAF9F6] hover:bg-[#F3F1EC] text-[#111827] text-xs font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  {copied ? (
                    <>
                      <Check className="w-4 h-4 text-[#059669]" />
                      <span className="text-[#059669]">Link Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-4 h-4 text-[#6B7280]" />
                      <span>Copy Campaign Link</span>
                    </>
                  )}
                </button>

                <a
                  href={whatsappUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-[#059669] hover:bg-[#047857] text-white text-xs font-semibold flex items-center justify-center gap-2 transition-colors shadow-2xs"
                >
                  <MessageCircle className="w-4 h-4" />
                  <span>Share on WhatsApp</span>
                </a>
              </div>
            </div>
          </aside>
        </div>
      </main>

      {/* Sticky Mobile Bottom Action Bar */}
      <div className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-white/95 backdrop-blur-md border-t border-[#E5E7EB] px-4 py-3 shadow-lg">
        <div className="flex items-center gap-2.5 max-w-md mx-auto">
          <button
            type="button"
            onClick={() => setIsDonateOpen(true)}
            className="flex-1 min-h-[46px] px-4 py-2.5 rounded-xl bg-[#0F766E] hover:bg-[#115E59] text-white text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer shadow-2xs"
          >
            <HeartHandshake className="w-4 h-4" />
            <span>Donate</span>
          </button>
          <a
            href={whatsappUrl}
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Share campaign on WhatsApp"
            className="min-h-[46px] px-4 py-2.5 rounded-xl bg-[#059669] hover:bg-[#047857] text-white text-sm font-semibold flex items-center justify-center gap-1.5 shrink-0 shadow-2xs"
          >
            <MessageCircle className="w-4 h-4" />
            <span>Share</span>
          </a>
        </div>
      </div>

      {/* Guest Donation Modal */}
      <GuestDonateModal
        campaign={campaign}
        isOpen={isDonateOpen}
        onClose={() => setIsDonateOpen(false)}
      />
    </div>
  );
}
