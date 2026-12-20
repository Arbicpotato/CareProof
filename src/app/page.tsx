'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import { motion, AnimatePresence } from 'framer-motion';
import { collection, onSnapshot } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import {
  Campaign,
  Donor,
  calculateTrustScore,
} from '@/lib/db';
import { DEMO_CAMPAIGNS, type PublicCampaign } from '@/lib/demoCampaigns';
import {
  ArrowRight,
  Building2,
  CheckCircle2,
  Clock,
  Menu,
  X,
  ChevronRight,
  ShieldCheck,
  FileCheck2,
  Lock,
  ReceiptText,
  Stethoscope,
} from 'lucide-react';

const ClinicalHuman3D = dynamic(() => import('@/components/ClinicalHuman3D'), {
  ssr: false,
  loading: () => (
    <div className="rounded-2xl border border-[#E5E7EB] p-8 h-[360px] sm:h-[460px] flex items-center justify-center bg-white shadow-xs">
      <div className="text-center space-y-2">
        <div className="w-7 h-7 border-2 border-[#0F766E] border-t-transparent rounded-full animate-spin mx-auto" />
        <p className="text-xs font-mono text-[#6B7280]">Loading 3D Clinical Twin...</p>
      </div>
    </div>
  ),
});

const easeOutExpo = [0.22, 1, 0.36, 1] as const;

const ESCROW_STAGES = [
  {
    index: '01',
    tag: 'Verification',
    icon: ShieldCheck,
    title: 'Hospital Verification First',
    body: 'Admission sheets and treatment cost estimates are audited by the treating hospital before milestone escrow tranches can unlock.',
  },
  {
    index: '02',
    tag: 'Dual-Rail Clarity',
    icon: Lock,
    title: 'Wallet Escrow vs. Razorpay',
    body: 'Web3 wallet donations lock inside our smart contract and issue a sample 80G receipt. Razorpay payments (UPI/card) are NOT held by the smart contract.',
  },
  {
    index: '03',
    tag: '30% / 40% / 30%',
    icon: CheckCircle2,
    title: 'Three-Stage Hospital Release',
    body: 'Escrowed wallet funds disburse directly to the hospital in three verified milestones: 30% admission, 40% surgery/therapy, and 30% discharge.',
  },
];

export default function MediTrustLanding() {
  const [liveCampaigns, setLiveCampaigns] = useState<PublicCampaign[]>([]);
  const [donors, setDonors] = useState<Donor[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    const unsubCampaigns = onSnapshot(
      collection(db, 'campaigns'),
      (snap) => {
        const list: PublicCampaign[] = [];
        snap.forEach((d) => {
          const raw = d.data() as Record<string, unknown>;
          // Only pick public-safe fields; never read patientPhone or private medical doc links
          list.push({
            id: d.id,
            patientName: String(raw.patientName || 'Patient'),
            title: String(raw.title || 'Medical Crowdfunding Appeal'),
            disease: String(raw.disease || 'Medical Care'),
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
            coverImage: typeof raw.coverImage === 'string' ? raw.coverImage : undefined,
            imageUrl: typeof raw.imageUrl === 'string' ? raw.imageUrl : undefined,
            verificationStatus:
              raw.verificationStatus === 'verified' ||
              raw.verificationStatus === 'pending' ||
              raw.verificationStatus === 'rejected'
                ? raw.verificationStatus
                : undefined,
          });
        });
        setLiveCampaigns(list);
        setIsLoading(false);
      },
      () => {
        setIsLoading(false);
      }
    );

    const unsubDonors = onSnapshot(
      collection(db, 'donors'),
      (snap) => {
        const list: Donor[] = [];
        snap.forEach((d) => list.push({ id: d.id, ...(d.data() as Omit<Donor, 'id'>) }));
        setDonors(list);
      },
      () => {}
    );

    return () => {
      unsubCampaigns();
      unsubDonors();
    };
  }, []);

  const isUsingDemo = !isLoading && liveCampaigns.length === 0;
  const campaigns: PublicCampaign[] = isUsingDemo ? DEMO_CAMPAIGNS : liveCampaigns;

  const partnerHospitals = Array.from(
    new Set(campaigns.map((c) => c.hospitalName).filter(Boolean))
  );

  const totalRaised = campaigns.reduce((acc, c) => acc + (c.raisedAmount || 0), 0);
  const totalTarget = campaigns.reduce((acc, c) => acc + (c.targetAmount || 0), 0);
  const totalVerified = campaigns.filter(
    (c) => c.verificationStatus === 'verified' || c.isHospitalVerified
  ).length;
  const verificationRate =
    campaigns.length > 0 ? Math.round((totalVerified / campaigns.length) * 100) : 0;
  const averageTrust =
    campaigns.length > 0
      ? Math.round(
          campaigns.reduce(
            (acc, c) => acc + (c.aiTrustScore || calculateTrustScore(c as Campaign)),
            0
          ) / campaigns.length
        )
      : 0;
  const fundingProgress =
    totalTarget > 0 ? Math.min(100, Math.round((totalRaised / totalTarget) * 100)) : 0;
  const uniqueDonorsCount = new Set(
    donors.map((d) => (d.name || 'anonymous').trim().toLowerCase())
  ).size;
  const featuredCampaign =
    campaigns.find((c) => c.verificationStatus === 'verified' || c.isHospitalVerified) ||
    campaigns[0];
  const showcaseCases = campaigns.slice(0, 6);

  return (
    <div className="min-h-screen bg-[#FAF9F6] text-[#111827] flex flex-col overflow-x-hidden">
      {/* Clean Editorial Header */}
      <header className="sticky top-0 z-40 w-full bg-white/95 backdrop-blur-md border-b border-[#E5E7EB]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
          <Link href="/" className="flex items-center gap-2.5 shrink-0">
            <svg className="w-7 h-7" viewBox="0 0 32 32" fill="none" aria-hidden="true">
              <rect width="32" height="32" rx="7" fill="#0F766E" />
              <path d="M16 8V24M8 16H24" stroke="#FFFFFF" strokeWidth="2.5" strokeLinecap="round" />
            </svg>
            <span className="text-base font-bold tracking-tight text-[#111827]">MediTrust</span>
          </Link>

          <nav aria-label="Primary navigation" className="hidden md:flex items-center gap-8 text-[13px] font-medium text-[#6B7280]">
            <a href="#cases" className="hover:text-[#111827] transition-colors">
              Active Cases
            </a>
            <a href="#how-it-works" className="hover:text-[#111827] transition-colors">
              Escrow Model
            </a>
            <a href="#metrics" className="hover:text-[#111827] transition-colors">
              Transparency
            </a>
            <Link href="/dashboard" className="hover:text-[#111827] transition-colors">
              Console
            </Link>
          </nav>

          <div className="flex items-center gap-2.5 shrink-0">
            <Link
              href="/login"
              className="hidden sm:inline-flex min-h-[40px] items-center px-3.5 py-2 rounded-xl text-[13px] font-medium text-[#374151] hover:text-[#111827] hover:bg-[#F3F1EC] transition-colors"
            >
              Sign in
            </Link>
            <a
              href="#cases"
              className="min-h-[40px] px-4 py-2 rounded-xl bg-[#0F766E] hover:bg-[#115E59] text-white text-[13px] font-semibold transition-colors inline-flex items-center gap-1.5 shadow-2xs"
            >
              <span>Browse Cases</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </a>
            <button
              type="button"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              aria-label="Toggle navigation menu"
              aria-expanded={mobileMenuOpen}
              className="md:hidden min-w-[40px] min-h-[40px] p-2 rounded-xl border border-[#E5E7EB] bg-[#FAF9F6] text-[#111827] flex items-center justify-center cursor-pointer"
            >
              {mobileMenuOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
            </button>
          </div>
        </div>

        <AnimatePresence>
          {mobileMenuOpen && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              className="md:hidden border-t border-[#E5E7EB] bg-white overflow-hidden"
            >
              <div className="px-4 py-3 space-y-1 text-sm font-medium">
                <a
                  href="#cases"
                  onClick={() => setMobileMenuOpen(false)}
                  className="block px-3 py-2.5 rounded-xl text-[#374151] hover:bg-[#FAF9F6]"
                >
                  Active Cases
                </a>
                <a
                  href="#how-it-works"
                  onClick={() => setMobileMenuOpen(false)}
                  className="block px-3 py-2.5 rounded-xl text-[#374151] hover:bg-[#FAF9F6]"
                >
                  Escrow Model (30/40/30)
                </a>
                <a
                  href="#metrics"
                  onClick={() => setMobileMenuOpen(false)}
                  className="block px-3 py-2.5 rounded-xl text-[#374151] hover:bg-[#FAF9F6]"
                >
                  Transparency &amp; Privacy
                </a>
                <Link
                  href="/dashboard"
                  onClick={() => setMobileMenuOpen(false)}
                  className="block px-3 py-2.5 rounded-xl text-[#374151] hover:bg-[#FAF9F6]"
                >
                  Clinical Console
                </Link>
                <Link
                  href="/login"
                  onClick={() => setMobileMenuOpen(false)}
                  className="block px-3 py-2.5 rounded-xl text-[#0F766E] font-semibold"
                >
                  Sign in / Register
                </Link>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </header>

      <main className="flex-1">
        {/* Hero */}
        <section className="border-b border-[#E5E7EB] bg-gradient-to-b from-white to-[#FAF9F6]">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-16 lg:py-20">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
              <motion.div
                initial={{ opacity: 0, y: 14 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.45, ease: easeOutExpo }}
                className="lg:col-span-5 space-y-6"
              >
                <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#F0FDFA] border border-[#99F6E4] text-[11px] font-mono uppercase tracking-widest text-[#0F766E] font-semibold">
                  <Lock className="w-3 h-3" />
                  <span>30 / 40 / 30 Milestone Escrow</span>
                </span>

                <h1 className="text-3xl sm:text-[44px] font-bold tracking-tight text-[#111827] leading-[1.08]">
                  Zero-fraud medical crowdfunding verified at every milestone.
                </h1>

                <p className="text-[15px] text-[#4B5563] leading-relaxed max-w-lg">
                  Backed by hospital verification and <strong>30% / 40% / 30%</strong> smart contract milestone escrow for Web3 wallet donations (admission, surgery, and discharge). Razorpay INR payments are processed directly and are not held by the smart contract.
                </p>

                <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-3 pt-1">
                  <a
                    href="#cases"
                    className="min-h-[48px] px-6 py-3 rounded-xl bg-[#0F766E] hover:bg-[#115E59] text-white text-sm font-semibold transition-colors inline-flex items-center justify-center gap-2 shadow-xs"
                  >
                    <span>Browse Active Cases</span>
                    <ArrowRight className="w-4 h-4" />
                  </a>
                  <Link
                    href="/login"
                    className="min-h-[48px] px-5 py-3 rounded-xl bg-white hover:bg-[#F3F1EC] text-[#111827] border border-[#E5E7EB] text-sm font-semibold transition-colors inline-flex items-center justify-center shadow-2xs"
                  >
                    Hospital / Patient Sign In
                  </Link>
                </div>

                {/* Trust Telemetry Strip */}
                <div className="rounded-2xl bg-white border border-[#E5E7EB] p-4 shadow-2xs space-y-3 max-w-md">
                  <div className="grid grid-cols-3 gap-3">
                    <div>
                      <div className="text-xl font-bold text-[#111827] tabular-nums">{averageTrust}%</div>
                      <div className="text-[11px] text-[#6B7280] mt-0.5">Avg. Audit Score</div>
                    </div>
                    <div>
                      <div className="text-xl font-bold text-[#0F766E] tabular-nums">30/40/30</div>
                      <div className="text-[11px] text-[#6B7280] mt-0.5">Wallet Escrow</div>
                    </div>
                    <div>
                      <div className="text-xl font-bold text-[#111827] tabular-nums">Sample</div>
                      <div className="text-[11px] text-[#6B7280] mt-0.5">80G Tax Receipt</div>
                    </div>
                  </div>
                  <div className="grid grid-cols-10 gap-1 h-1.5 rounded-full overflow-hidden" aria-hidden="true">
                    <div className="col-span-3 bg-[#0F766E] rounded-l-full" />
                    <div className="col-span-4 bg-[#059669]" />
                    <div className="col-span-3 bg-[#0F766E]/40 rounded-r-full" />
                  </div>
                </div>
              </motion.div>

              <motion.div
                initial={{ opacity: 0, y: 14 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.45, delay: 0.08, ease: easeOutExpo }}
                className="lg:col-span-7 min-w-0"
              >
                <ClinicalHuman3D
                  patientName={featuredCampaign?.patientName || 'Active Patient Twin'}
                  disease={featuredCampaign?.disease || 'Multi-System Clinical Scan'}
                  hospitalName={featuredCampaign?.hospitalName || 'Partner Medical Center'}
                  trustScore={
                    featuredCampaign
                      ? featuredCampaign.aiTrustScore || calculateTrustScore(featuredCampaign as Campaign)
                      : averageTrust
                  }
                  isVerified={
                    featuredCampaign
                      ? featuredCampaign.verificationStatus === 'verified' ||
                        featuredCampaign.isHospitalVerified
                      : true
                  }
                />
              </motion.div>
            </div>
          </div>
        </section>

        {/* Hospital Network Bar */}
        {partnerHospitals.length > 0 && (
          <section className="border-b border-[#E5E7EB] bg-[#F3F1EC]/70">
            <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4 flex flex-col md:flex-row items-center justify-between gap-3">
              <span className="text-[11px] font-mono uppercase tracking-widest text-[#6B7280]">
                Active Hospital Billing Nodes
              </span>
              <div className="flex flex-wrap items-center justify-center gap-x-7 gap-y-2">
                {partnerHospitals.slice(0, 5).map((hospital) => (
                  <span key={hospital} className="inline-flex items-center gap-1.5 text-xs font-medium text-[#374151]">
                    <Building2 className="w-3.5 h-3.5 text-[#0F766E] shrink-0" />
                    <span>{hospital}</span>
                  </span>
                ))}
              </div>
            </div>
          </section>
        )}

        {/* Active Cases Showcase */}
        <section id="cases" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 sm:py-20 border-b border-[#E5E7EB]">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-8 sm:mb-10">
            <div>
              <span className="text-[11px] font-mono uppercase tracking-widest text-[#0F766E] font-semibold block">
                Public Appeals
              </span>
              <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#111827] mt-1">
                Active Patient Campaigns
              </h2>
              <p className="text-sm text-[#6B7280] mt-1.5 max-w-2xl leading-relaxed">
                {isUsingDemo
                  ? 'Showing demo patient appeals until live campaigns are published in Firestore.'
                  : 'Inspect hospital verification status, 30/40/30 milestone progress, and donate without logging in.'}
              </p>
            </div>
            <Link
              href="/dashboard"
              className="inline-flex min-h-[40px] items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#E5E7EB] bg-white hover:bg-[#F3F1EC] text-xs font-semibold text-[#0F766E] shrink-0 shadow-2xs transition-colors"
            >
              <span>Manage in Console ({campaigns.length})</span>
              <ChevronRight className="w-4 h-4" />
            </Link>
          </div>

          {isLoading ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {[0, 1, 2].map((i) => (
                <div key={i} className="rounded-2xl border border-[#E5E7EB] p-6 h-80 animate-pulse bg-white" />
              ))}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {showcaseCases.map((c, idx) => {
                const safeTarget = Math.max(1, c.targetAmount || 1);
                const safeRaised = Math.max(0, c.raisedAmount || 0);
                const pct = Math.min(100, Math.round((safeRaised / safeTarget) * 100));
                const trust = c.aiTrustScore || calculateTrustScore(c as Campaign);
                const isVerified =
                  c.verificationStatus === 'verified' ||
                  (c.verificationStatus !== 'pending' && c.isHospitalVerified);
                const campaignHref = `/campaign/${encodeURIComponent(c.id || `demo-${idx}`)}`;
                const coverSrc = c.coverImage || c.imageUrl;

                return (
                  <article
                    key={c.id || idx}
                    className="bg-white rounded-2xl border border-[#E5E7EB] shadow-xs hover:shadow-md hover:border-[#D1D5DB] transition-all flex flex-col justify-between overflow-hidden"
                  >
                    {/* Aspect-Ratio Cover Header */}
                    <div>
                      <Link href={campaignHref} className="block relative aspect-[16/9] bg-[#111827] overflow-hidden">
                        {coverSrc ? (
                          /* eslint-disable-next-line @next/next/no-img-element */
                          <img
                            src={coverSrc}
                            alt={`${c.title} cover`}
                            className="w-full h-full object-cover transition-transform duration-300 hover:scale-[1.02]"
                          />
                        ) : (
                          <div className="w-full h-full bg-gradient-to-br from-[#0F766E] via-[#115E59] to-[#0B1120] p-4 flex flex-col justify-between text-white">
                            <div className="flex items-center justify-between gap-2">
                              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/15 backdrop-blur-xs text-[11px] font-medium truncate max-w-[65%]">
                                <Stethoscope className="w-3 h-3 shrink-0" />
                                <span className="truncate">{c.disease}</span>
                              </span>
                              <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-black/25 border border-white/15 text-teal-100 tabular-nums shrink-0">
                                {trust}% Audit
                              </span>
                            </div>
                            <div>
                              <span className="text-[10px] font-mono uppercase tracking-widest text-teal-200 block">
                                Patient Beneficiary
                              </span>
                              <p className="text-base font-bold tracking-tight truncate mt-0.5">
                                {c.patientName}
                              </p>
                            </div>
                          </div>
                        )}
                      </Link>

                      <div className="p-5 pb-0 space-y-3">
                        <div className="flex items-center justify-between gap-2">
                          {isVerified ? (
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#ECFDF5] border border-[#A7F3D0] text-[#059669] text-[11px] font-semibold">
                              <CheckCircle2 className="w-3 h-3" />
                              <span>Hospital Verified</span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-amber-800 text-[11px] font-semibold">
                              <Clock className="w-3 h-3 text-amber-600" />
                              <span>Pending Audit</span>
                            </span>
                          )}
                          <span className="text-[11px] font-mono text-[#6B7280] tabular-nums">
                            {c.daysLeft}d left
                          </span>
                        </div>

                        <Link href={campaignHref} className="block group">
                          <h3 className="font-bold text-base text-[#111827] group-hover:text-[#0F766E] transition-colors leading-snug line-clamp-2">
                            {c.title}
                          </h3>
                        </Link>

                        <p className="text-xs text-[#6B7280] flex items-center gap-1.5">
                          <Building2 className="w-3.5 h-3.5 text-[#0F766E] shrink-0" />
                          <span className="truncate">{c.hospitalName}</span>
                        </p>
                      </div>
                    </div>

                    <div className="p-5 space-y-4">
                      <div>
                        <div className="flex justify-between text-xs font-bold text-[#111827] mb-1.5 tabular-nums">
                          <span>₹{safeRaised.toLocaleString()}</span>
                          <span className="text-[#6B7280] font-normal">
                            of ₹{safeTarget.toLocaleString()} ({pct}%)
                          </span>
                        </div>
                        <div className="w-full bg-[#F3F1EC] h-2 rounded-full overflow-hidden">
                          <div className="bg-[#0F766E] h-full rounded-full" style={{ width: `${pct}%` }} />
                        </div>
                      </div>

                      <Link
                        href={campaignHref}
                        className="w-full min-h-[44px] py-2.5 px-4 rounded-xl bg-[#FAF9F6] border border-[#E5E7EB] hover:border-[#0F766E] hover:bg-[#0F766E] hover:text-white text-[#111827] text-xs font-semibold transition-colors flex items-center justify-center gap-1.5"
                      >
                        <span>View Campaign &amp; Donate</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </Link>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>

        {/* How Escrow Works — 3-Step Visual Strip */}
        <section id="how-it-works" className="bg-[#F3F1EC]/65 border-b border-[#E5E7EB]">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 sm:py-20 space-y-10">
            <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
              <div className="max-w-2xl">
                <p className="text-xs font-mono uppercase tracking-widest text-[#0F766E] font-semibold">
                  Escrow Architecture
                </p>
                <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#111827] mt-2">
                  How Escrow Works: 30% / 40% / 30% Milestone Release
                </h2>
              </div>

              {/* Horizontal 30 / 40 / 30 Breakdown Pill */}
              <div className="bg-white rounded-2xl border border-[#E5E7EB] p-3.5 shadow-2xs w-full lg:w-96 space-y-2">
                <div className="flex items-center justify-between text-[11px] font-mono text-[#6B7280] tabular-nums">
                  <span>30% Admission</span>
                  <span>40% Surgery</span>
                  <span>30% Discharge</span>
                </div>
                <div className="grid grid-cols-10 gap-1 h-2.5 rounded-full overflow-hidden">
                  <div className="col-span-3 bg-[#0F766E] rounded-l-full" />
                  <div className="col-span-4 bg-[#059669]" />
                  <div className="col-span-3 bg-[#0F766E]/55 rounded-r-full" />
                </div>
              </div>
            </div>

            <div className="relative grid grid-cols-1 md:grid-cols-3 gap-6 sm:gap-8">
              {ESCROW_STAGES.map((stage, i) => {
                const Icon = stage.icon;
                return (
                  <div
                    key={stage.index}
                    className="relative bg-white rounded-2xl border border-[#E5E7EB] p-6 shadow-2xs space-y-3.5"
                  >
                    <div className="flex items-center justify-between">
                      <div className="w-10 h-10 rounded-xl bg-[#F0FDFA] border border-[#99F6E4] text-[#0F766E] flex items-center justify-center">
                        <Icon className="w-5 h-5" />
                      </div>
                      <span className="px-2.5 py-1 rounded-full bg-[#FAF9F6] border border-[#E5E7EB] text-[11px] font-mono font-semibold text-[#0F766E]">
                        {stage.index} &middot; {stage.tag}
                      </span>
                    </div>
                    <h3 className="text-base font-bold text-[#111827]">{stage.title}</h3>
                    <p className="text-sm text-[#4B5563] leading-relaxed">{stage.body}</p>
                    {i < ESCROW_STAGES.length - 1 && (
                      <div
                        aria-hidden="true"
                        className="hidden md:flex absolute -right-5 top-1/2 -translate-y-1/2 z-10 w-6 h-6 rounded-full bg-white border border-[#E5E7EB] items-center justify-center text-[#0F766E] shadow-2xs"
                      >
                        <ArrowRight className="w-3.5 h-3.5" />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* Live Platform Metrics & Governance */}
        <section id="metrics" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 sm:py-20">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
            <div className="lg:col-span-6 grid grid-cols-1 sm:grid-cols-2 gap-6">
              <div className="bg-white rounded-2xl border border-[#E5E7EB] shadow-xs p-6 space-y-4">
                <div className="flex items-center justify-between text-xs text-[#6B7280]">
                  <span>Total Raised Across Cases</span>
                  <span className="font-mono text-[#0F766E] font-semibold tabular-nums">{fundingProgress}%</span>
                </div>
                <div className="text-3xl font-bold tracking-tight text-[#111827] tabular-nums">
                  ₹{totalRaised.toLocaleString()}
                </div>
                <div className="w-full bg-[#F3F1EC] h-2 rounded-full overflow-hidden">
                  <div className="bg-[#0F766E] h-full rounded-full" style={{ width: `${fundingProgress}%` }} />
                </div>
                <p className="text-xs text-[#6B7280] tabular-nums">
                  {uniqueDonorsCount} public donors &middot; Goal ₹{totalTarget.toLocaleString()}
                </p>
              </div>

              <div className="bg-white rounded-2xl border border-[#E5E7EB] shadow-xs p-6 space-y-4">
                <div className="flex items-center justify-between text-xs text-[#6B7280]">
                  <span>Hospital Verification</span>
                  <span className="font-mono text-[#059669] font-semibold">Live</span>
                </div>
                <div className="text-3xl font-bold tracking-tight text-[#111827] tabular-nums">{verificationRate}%</div>
                <div className="w-full bg-[#F3F1EC] h-2 rounded-full overflow-hidden">
                  <div className="bg-[#059669] h-full rounded-full" style={{ width: `${verificationRate}%` }} />
                </div>
                <p className="text-xs text-[#6B7280] tabular-nums">
                  {totalVerified} of {campaigns.length} active appeals verified
                </p>
              </div>
            </div>

            <div className="lg:col-span-6 bg-white rounded-2xl border border-[#E5E7EB] shadow-xs p-6 sm:p-7 space-y-4">
              <h2 className="text-xl font-bold tracking-tight text-[#111827]">
                Clinical Governance &amp; Privacy Guarantees
              </h2>
              <div className="divide-y divide-[#E5E7EB]">
                {[
                  {
                    icon: FileCheck2,
                    label: 'Donor & Patient Privacy Protected',
                    desc: 'Phone numbers, donor emails, and clinical documents are never exposed on public campaign pages.',
                  },
                  {
                    icon: Lock,
                    label: '30% / 40% / 30% Wallet Smart Escrow',
                    desc: 'Web3 wallet donations release in three verified stages; Razorpay payments are NOT held by the smart contract.',
                  },
                  {
                    icon: ReceiptText,
                    label: 'Sample 80G Tax Receipts',
                    desc: 'Generated 80G receipts are clearly labelled as sample certificates unless issued by a registered organisation.',
                  },
                  {
                    icon: ShieldCheck,
                    label: 'Hospital Authority Sign-Off',
                    desc: 'Direct billing node confirmation required before releasing each on-chain milestone tranche.',
                  },
                ].map((item) => {
                  const Icon = item.icon;
                  return (
                    <div key={item.label} className="py-3.5 first:pt-1 last:pb-1 flex items-start gap-3">
                      <div className="w-8 h-8 rounded-lg bg-[#F0FDFA] border border-[#99F6E4] text-[#0F766E] flex items-center justify-center shrink-0 mt-0.5">
                        <Icon className="w-4 h-4" />
                      </div>
                      <div>
                        <div className="text-sm font-semibold text-[#111827]">{item.label}</div>
                        <div className="text-xs text-[#6B7280] mt-0.5 leading-relaxed">{item.desc}</div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="border-t border-[#E5E7EB] bg-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 grid grid-cols-1 md:grid-cols-4 gap-8 text-xs">
          <div className="md:col-span-2 space-y-3">
            <span className="font-bold text-sm text-[#111827] block">MediTrust</span>
            <p className="text-[#6B7280] max-w-md leading-relaxed">
              Verified medical crowdfunding connecting patients, hospitals, and donors. Wallet donations follow 30% / 40% / 30% smart contract milestone escrow; Razorpay payments are not held by the smart contract.
            </p>
          </div>

          <div className="space-y-2.5">
            <span className="font-semibold text-[#111827] block">Platform</span>
            <ul className="space-y-2 text-[#6B7280]">
              <li><a href="#cases" className="hover:text-[#111827]">Active Cases</a></li>
              <li><Link href="/dashboard" className="hover:text-[#111827]">Clinical Console</Link></li>
              <li><Link href="/login" className="hover:text-[#111827]">Sign In</Link></li>
            </ul>
          </div>

          <div className="space-y-2.5">
            <span className="font-semibold text-[#111827] block">Compliance</span>
            <ul className="space-y-2 text-[#6B7280]">
              <li><a href="#how-it-works" className="hover:text-[#111827]">30/40/30 Escrow Model</a></li>
              <li><a href="#metrics" className="hover:text-[#111827]">Live Metrics &amp; Privacy</a></li>
              <li><span>Sample 80G Tax Receipts</span></li>
            </ul>
          </div>
        </div>

        <div className="border-t border-[#E5E7EB] py-5 bg-[#FAF9F6]">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-[#6B7280]">
            <p>&copy; {new Date().getFullYear()} MediTrust. All rights reserved.</p>
            <span className="font-mono text-[11px]">30% / 40% / 30% Wallet Escrow &middot; Sample 80G</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
