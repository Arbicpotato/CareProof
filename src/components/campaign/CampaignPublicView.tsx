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
      // Fallback for restricted clipboard contexts
      setCopied(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] flex flex-col">
        <header className="bg-white border-b border-[#E2E8F0] h-16 px-4 sm:px-8 flex items-center justify-between">
          <Link href="/" className="flex items-center gap-2.5">
            <svg className="w-7 h-7" viewBox="0 0 32 32" fill="none" aria-hidden="true">
              <rect width="32" height="32" rx="7" fill="#0F766E" />
              <path d="M16 8V24M8 16H24" stroke="#FFFFFF" strokeWidth="2.5" strokeLinecap="round" />
            </svg>
            <span className="text-base font-bold tracking-tight text-[#0F172A]">MediTrust</span>
          </Link>
        </header>
        <main className="max-w-6xl w-full mx-auto px-4 sm:px-6 py-8 space-y-6">
          <div className="h-64 rounded-2xl bg-white border border-[#E2E8F0] animate-pulse" />
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-8 h-96 rounded-2xl bg-white border border-[#E2E8F0] animate-pulse" />
            <div className="lg:col-span-4 h-96 rounded-2xl bg-white border border-[#E2E8F0] animate-pulse" />
          </div>
        </main>
      </div>
    );
  }

  if (!campaign) {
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
        </header>
        <main className="flex-1 flex items-center justify-center p-4">
          <div className="surface-card rounded-2xl p-8 max-w-md w-full text-center space-y-4">
            <div className="w-12 h-12 rounded-xl bg-amber-50 border border-amber-200 text-amber-600 flex items-center justify-center mx-auto">
              <ShieldAlert className="w-6 h-6" />
            </div>
            <h1 className="text-xl font-bold text-[#0F172A]">Campaign Not Found</h1>
            <p className="text-sm text-[#64748B]">
              We couldn&apos;t locate a public campaign matching ID{' '}
              <span className="font-mono text-[#0F172A] break-all">{campaignId}</span>.
            </p>
            <Link
              href="/"
              className="inline-flex min-h-[44px] items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#0F766E] hover:bg-[#115E59] text-white text-sm font-semibold transition-colors"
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
    <div className="min-h-screen bg-[#F8FAFC] text-[#0F172A] flex flex-col overflow-x-hidden pb-24 md:pb-0">
      {/* Header */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-[#E2E8F0]">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <Link href="/" className="flex items-center gap-2 shrink-0">
              <svg className="w-7 h-7" viewBox="0 0 32 32" fill="none" aria-hidden="true">
                <rect width="32" height="32" rx="7" fill="#0F766E" />
                <path d="M16 8V24M8 16H24" stroke="#FFFFFF" strokeWidth="2.5" strokeLinecap="round" />
              </svg>
              <span className="text-base font-bold tracking-tight text-[#0F172A]">MediTrust</span>
            </Link>
            <span className="hidden sm:inline text-[#CBD5E1]">/</span>
            <Link
              href="/#cases"
              className="hidden sm:inline-flex items-center gap-1 text-xs font-medium text-[#64748B] hover:text-[#0F172A] truncate"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>All Campaigns</span>
            </Link>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <Link
              href={`/login?redirect=${encodeURIComponent(`/campaign/${campaignId}`)}`}
              className="px-3 py-2 rounded-lg text-xs font-medium text-[#334155] hover:bg-[#F1F5F9] transition-colors"
            >
              Sign in
            </Link>
            <button
              type="button"
              onClick={() => setIsDonateOpen(true)}
              className="hidden sm:inline-flex min-h-[40px] px-4 py-2 rounded-lg bg-[#0F766E] hover:bg-[#115E59] text-white text-xs font-semibold items-center gap-1.5 transition-colors cursor-pointer"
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
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0F766E]"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to all campaigns</span>
          </Link>
        </div>

        {/* Demo notice if fallback */}
        {campaign.isDemo && (
          <div className="rounded-xl bg-[#F0FDFA] border border-[#99F6E4] px-4 py-3 text-xs text-[#0F766E] flex items-start gap-2.5">
            <Info className="w-4 h-4 shrink-0 mt-0.5" />
            <span>
              <strong>Demo Showcase Appeal:</strong> Showing a sample patient record for demonstration because no matching live Firestore campaign was found.
            </span>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left Primary Content */}
          <div className="lg:col-span-8 space-y-6 min-w-0">
            {/* Cover + Title Card */}
            <article className="surface-card rounded-2xl overflow-hidden">
              {coverSrc ? (
                <div className="relative h-52 sm:h-72 w-full bg-[#0F172A]">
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
                      <span className="text-[11px] font-mono px-2.5 py-1 rounded-md bg-black/25 text-teal-100">
                        {campaign.icdCode}
                      </span>
                    )}
                  </div>
                  <div className="mt-6 flex items-end justify-between gap-4">
                    <div className="space-y-1 min-w-0">
                      <p className="text-xs font-mono uppercase tracking-widest text-teal-200">
                        Patient Beneficiary
                      </p>
                      <p className="text-lg sm:text-xl font-bold truncate">
                        {campaign.patientName}
                      </p>
                    </div>
                    <div className="hidden sm:flex items-center gap-2 text-xs text-teal-100 bg-white/10 px-3 py-1.5 rounded-lg shrink-0">
                      <Building2 className="w-4 h-4" />
                      <span>{campaign.hospitalName}</span>
                    </div>
                  </div>
                </div>
              )}

              <div className="p-5 sm:p-6 space-y-5">
                {/* Verification & Status Badges */}
                <div className="flex flex-wrap items-center gap-2">
                  {isVerified ? (
                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#ECFDF5] border border-[#A7F3D0] text-[#059669] text-xs font-semibold">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>Verified by Hospital</span>
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-50 border border-amber-200 text-amber-800 text-xs font-medium">
                      <Clock className="w-3.5 h-3.5 text-amber-600" />
                      <span>Verification Pending</span>
                    </span>
                  )}

                  {campaign.surgeryStatus && (
                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#F1F5F9] border border-[#E2E8F0] text-[#334155] text-xs font-medium">
                      <span>Treatment: {campaign.surgeryStatus}</span>
                    </span>
                  )}

                  {campaign.aiTrustScore ? (
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#F0FDFA] border border-[#CCFBF1] text-[#0F766E] text-xs font-mono font-semibold">
                      {campaign.aiTrustScore}% Audit Score
                    </span>
                  ) : null}
                </div>

                <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#0F172A] leading-snug break-words">
                  {campaign.title}
                </h1>

                {/* Hospital / Treatment Summary */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] p-4 text-xs">
                  <div className="space-y-1 min-w-0">
                    <span className="text-[11px] font-mono uppercase tracking-wider text-[#64748B] block">
                      Treating Hospital
                    </span>
                    <p className="font-semibold text-[#0F172A] flex items-start gap-1.5 break-words">
                      <Building2 className="w-3.5 h-3.5 text-[#0F766E] shrink-0 mt-0.5" />
                      <span>{campaign.hospitalName}</span>
                    </p>
                  </div>
                  <div className="space-y-1 min-w-0">
                    <span className="text-[11px] font-mono uppercase tracking-wider text-[#64748B] block">
                      Diagnosis / Condition
                    </span>
                    <p className="font-semibold text-[#0F172A] break-words">
                      {campaign.disease}
                      {campaign.icdCode ? ` (${campaign.icdCode})` : ''}
                    </p>
                  </div>
                  <div className="space-y-1">
                    <span className="text-[11px] font-mono uppercase tracking-wider text-[#64748B] block">
                      Timeline Window
                    </span>
                    <p className="font-semibold text-[#0F172A] flex items-center gap-1.5">
                      <CalendarClock className="w-3.5 h-3.5 text-[#0F766E] shrink-0" />
                      <span>{campaign.daysLeft} days remaining</span>
                    </p>
                  </div>
                </div>

                {/* Patient Story (never exposes phone numbers or medical docs) */}
                <div className="space-y-2.5 pt-1">
                  <h2 className="text-base font-bold text-[#0F172A]">Patient Story &amp; Treatment Plan</h2>
                  <p className="text-sm text-[#334155] leading-relaxed whitespace-pre-line break-words">
                    {campaign.story || 'Clinical intake summary and patient story will appear here.'}
                  </p>
                </div>

                {/* Cost Allocation Breakdown if available */}
                {campaign.expenseBreakdown && (
                  <div className="border-t border-[#E2E8F0] pt-4 space-y-2.5">
                    <h3 className="text-xs font-mono uppercase tracking-wider text-[#64748B] font-semibold">
                      Estimated Treatment Cost Allocation
                    </h3>
                    <div className="grid grid-cols-3 gap-2.5 text-xs">
                      <div className="rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] p-3">
                        <span className="text-[#64748B] block">Surgery / Care</span>
                        <span className="text-sm font-bold text-[#0F172A] tabular-nums">
                          {campaign.expenseBreakdown.surgery}%
                        </span>
                      </div>
                      <div className="rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] p-3">
                        <span className="text-[#64748B] block">Medicines</span>
                        <span className="text-sm font-bold text-[#0F172A] tabular-nums">
                          {campaign.expenseBreakdown.medicines}%
                        </span>
                      </div>
                      <div className="rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] p-3">
                        <span className="text-[#64748B] block">ICU &amp; Ward</span>
                        <span className="text-sm font-bold text-[#0F172A] tabular-nums">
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
              className="rounded-2xl border border-[#99F6E4] bg-[#F0FDFA] p-5 space-y-2.5"
            >
              <div className="flex items-center gap-2 text-sm font-bold text-[#0F766E]">
                <Lock className="w-4 h-4 shrink-0" />
                <span>How Milestone Escrow Works on This Campaign</span>
              </div>
              <ul className="text-xs text-[#134E4A] space-y-1.5 leading-relaxed list-disc pl-5">
                <li>
                  <strong>Web3 Wallet Donations:</strong> Held directly by the MediTrust smart contract and released to the hospital in three verified stages (<strong>30%</strong> admission, <strong>40%</strong> surgery/therapy, <strong>30%</strong> post-op discharge).
                </li>
                <li>
                  <strong>Razorpay Payments (UPI / Card / NetBanking):</strong> Processed via Razorpay and <strong>NOT held by the smart contract</strong>.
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
            <div className="surface-card rounded-2xl p-5 sm:p-6 space-y-5">
              <div className="space-y-2">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-2xl sm:text-3xl font-bold text-[#0F172A] tabular-nums">
                    ₹{safeRaised.toLocaleString()}
                  </span>
                  <span className="text-xs font-mono font-semibold text-[#0F766E] tabular-nums">
                    {pct}% funded
                  </span>
                </div>
                <p className="text-xs text-[#64748B] tabular-nums">
                  raised of ₹{safeTarget.toLocaleString()} medical goal
                </p>
                <div
                  className="w-full h-2.5 rounded-full bg-[#F1F5F9] overflow-hidden"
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
                <div className="flex items-center justify-between text-xs text-[#64748B] pt-1">
                  <span>{donors.length} supporters</span>
                  <span>{campaign.daysLeft} days left</span>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setIsDonateOpen(true)}
                className="w-full min-h-[48px] px-5 py-3 rounded-xl bg-[#0F766E] hover:bg-[#115E59] text-white text-sm font-semibold shadow-sm transition-colors flex items-center justify-center gap-2 cursor-pointer"
              >
                <HeartHandshake className="w-4 h-4" />
                <span>Donate Without Logging In</span>
              </button>

              <p className="text-[11px] text-[#64748B] text-center leading-relaxed">
                Web3 wallet donations lock in 30% / 40% / 30% escrow. Razorpay payments are not smart-contract held.
              </p>
            </div>

            {/* Share & QR Card */}
            <div className="surface-card rounded-2xl p-5 sm:p-6 space-y-4">
              <div className="flex items-center gap-2 text-sm font-bold text-[#0F172A]">
                <QrCode className="w-4 h-4 text-[#0F766E]" />
                <span>Share Campaign</span>
              </div>
              <p className="text-xs text-[#64748B]">
                Scan or share this public campaign link to help reach the medical goal faster.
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
                  className="w-full min-h-[44px] px-4 py-2.5 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] hover:bg-[#F1F5F9] text-[#0F172A] text-xs font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  {copied ? (
                    <>
                      <Check className="w-4 h-4 text-[#059669]" />
                      <span className="text-[#059669]">Link Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-4 h-4 text-[#475569]" />
                      <span>Copy Campaign Link</span>
                    </>
                  )}
                </button>

                <a
                  href={whatsappUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-[#059669] hover:bg-[#047857] text-white text-xs font-semibold flex items-center justify-center gap-2 transition-colors"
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
      <div className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-white/95 backdrop-blur-md border-t border-[#E2E8F0] px-4 py-3 shadow-lg">
        <div className="flex items-center gap-2.5 max-w-md mx-auto">
          <button
            type="button"
            onClick={() => setIsDonateOpen(true)}
            className="flex-1 min-h-[44px] px-4 py-2.5 rounded-xl bg-[#0F766E] hover:bg-[#115E59] text-white text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer"
          >
            <HeartHandshake className="w-4 h-4" />
            <span>Donate</span>
          </button>
          <a
            href={whatsappUrl}
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Share campaign on WhatsApp"
            className="min-h-[44px] px-4 py-2.5 rounded-xl bg-[#059669] hover:bg-[#047857] text-white text-sm font-semibold flex items-center justify-center gap-1.5 shrink-0"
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
