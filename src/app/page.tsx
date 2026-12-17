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
} from 'lucide-react';

const ClinicalHuman3D = dynamic(() => import('@/components/ClinicalHuman3D'), {
  ssr: false,
  loading: () => (
    <div className="rounded-2xl border border-[#E2E8F0] p-8 h-[360px] sm:h-[460px] flex items-center justify-center bg-white">
      <div className="text-center space-y-2">
        <div className="w-7 h-7 border-2 border-[#0F766E] border-t-transparent rounded-full animate-spin mx-auto" />
        <p className="text-xs font-mono text-[#64748B]">Loading 3D Clinical Twin...</p>
      </div>
    </div>
  ),
});

const easeOutExpo = [0.22, 1, 0.36, 1] as const;

const ESCROW_STAGES = [
  {
    index: '01',
    title: 'Hospital Verification First',
    body: 'Admission records and treatment estimates are reviewed by the hospital before milestone escrow tranches can be unlocked.',
  },
  {
    index: '02',
    title: 'Wallet Escrow vs. Razorpay Transparency',
    body: 'Web3 wallet donations lock in our smart contract and generate a sample 80G tax receipt. Razorpay payments (UPI/card) are NOT held by the smart contract.',
  },
  {
    index: '03',
    title: 'Three-Stage Release (30% / 40% / 30%)',
    body: 'Escrowed wallet funds disburse in three verified stages: 30% on admission, 40% during surgical/therapy execution, and 30% at discharge.',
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
            aiTrustScore: typeof raw.aiTrustScore === 'number' ? raw.aiTrustScore : undefined,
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
    <div className="min-h-screen bg-[#FFFFFF] text-[#0F172A] flex flex-col overflow-x-hidden">
      {/* Clean Editorial Header */}
      <header className="sticky top-0 z-40 w-full bg-white/95 backdrop-blur-md border-b border-[#E2E8F0]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
          <Link href="/" className="flex items-center gap-2.5 shrink-0">
            <svg className="w-7 h-7" viewBox="0 0 32 32" fill="none" aria-hidden="true">
              <rect width="32" height="32" rx="7" fill="#0F766E" />
              <path d="M16 8V24M8 16H24" stroke="#FFFFFF" strokeWidth="2.5" strokeLinecap="round" />
            </svg>
            <span className="text-base font-bold tracking-tight text-[#0F172A]">MediTrust</span>
          </Link>

          <nav aria-label="Primary navigation" className="hidden md:flex items-center gap-8 text-[13px] font-medium text-[#475569]">
            <a href="#cases" className="hover:text-[#0F172A] transition-colors">
              Active Cases
            </a>
            <a href="#how-it-works" className="hover:text-[#0F172A] transition-colors">
              Escrow Model
            </a>
            <a href="#metrics" className="hover:text-[#0F172A] transition-colors">
              Transparency
            </a>
            <Link href="/dashboard" className="hover:text-[#0F172A] transition-colors">
              Console
            </Link>
          </nav>

          <div className="flex items-center gap-2.5 shrink-0">
            <Link
              href="/login"
              className="hidden sm:inline-flex px-3.5 py-2 rounded-lg text-[13px] font-medium text-[#334155] hover:text-[#0F172A] hover:bg-[#F1F5F9] transition-colors"
            >
              Sign in
            </Link>
            <a
              href="#cases"
              className="min-h-[40px] px-4 py-2 rounded-lg bg-[#0F766E] hover:bg-[#115E59] text-white text-[13px] font-semibold transition-colors inline-flex items-center gap-1.5"
            >
              <span>Browse Cases</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </a>
            <button
              type="button"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              aria-label="Toggle navigation menu"
              aria-expanded={mobileMenuOpen}
              className="md:hidden min-w-[40px] min-h-[40px] p-2 rounded-lg border border-[#E2E8F0] text-[#0F172A] flex items-center justify-center cursor-pointer"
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
              className="md:hidden border-t border-[#E2E8F0] bg-white overflow-hidden"
            >
              <div className="px-4 py-3 space-y-1 text-sm font-medium">
                <a
                  href="#cases"
                  onClick={() => setMobileMenuOpen(false)}
                  className="block px-3 py-2.5 rounded-lg text-[#334155] hover:bg-[#F8FAFC]"
                >
                  Active Cases
                </a>
                <a
                  href="#how-it-works"
                  onClick={() => setMobileMenuOpen(false)}
                  className="block px-3 py-2.5 rounded-lg text-[#334155] hover:bg-[#F8FAFC]"
                >
                  Escrow Model (30/40/30)
                </a>
                <a
                  href="#metrics"
                  onClick={() => setMobileMenuOpen(false)}
                  className="block px-3 py-2.5 rounded-lg text-[#334155] hover:bg-[#F8FAFC]"
                >
                  Transparency
                </a>
                <Link
                  href="/dashboard"
                  onClick={() => setMobileMenuOpen(false)}
                  className="block px-3 py-2.5 rounded-lg text-[#334155] hover:bg-[#F8FAFC]"
                >
                  Clinical Console
                </Link>
                <Link
                  href="/login"
                  onClick={() => setMobileMenuOpen(false)}
                  className="block px-3 py-2.5 rounded-lg text-[#0F766E] font-semibold"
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
        <section className="border-b border-[#E2E8F0] bg-[#FFFFFF]">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-14 lg:py-20">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
              <motion.div
                initial={{ opacity: 0, y: 14 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.45, ease: easeOutExpo }}
                className="lg:col-span-5 space-y-6"
              >
                <p className="text-xs font-mono uppercase tracking-widest text-[#0F766E] font-semibold">
                  Milestone Escrow Medical Crowdfunding
                </p>

                <h1 className="text-3xl sm:text-[44px] font-bold tracking-tight text-[#0F172A] leading-[1.1]">
                  Medical crowdfunding verified at every clinical milestone.
                </h1>

                <p className="text-[15px] text-[#475569] leading-relaxed max-w-lg">
                  Web3 wallet donations are held in smart contract escrow and released in three verified stages (<strong>30%</strong> admission, <strong>40%</strong> surgery, <strong>30%</strong> discharge). Razorpay payments are processed directly and are not held by the smart contract.
                </p>

                <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-3 pt-1">
                  <a
                    href="#cases"
                    className="min-h-[46px] px-5 py-3 rounded-lg bg-[#0F766E] hover:bg-[#115E59] text-white text-sm font-semibold transition-colors inline-flex items-center justify-center gap-2"
                  >
                    <span>Browse Active Cases</span>
                    <ArrowRight className="w-4 h-4" />
                  </a>
                  <Link
                    href="/login"
                    className="min-h-[46px] px-5 py-3 rounded-lg bg-[#F8FAFC] hover:bg-[#F1F5F9] text-[#0F172A] border border-[#E2E8F0] text-sm font-medium transition-colors inline-flex items-center justify-center"
                  >
                    Hospital / Patient Sign In
                  </Link>
                </div>

                <div className="grid grid-cols-3 gap-4 sm:gap-6 pt-7 border-t border-[#E2E8F0] max-w-md">
                  <div>
                    <div className="text-xl font-bold text-[#0F172A] tabular-nums">{averageTrust}%</div>
                    <div className="text-xs text-[#64748B] mt-0.5">Avg. Audit Score</div>
                  </div>
                  <div>
                    <div className="text-xl font-bold text-[#0F172A] tabular-nums">30/40/30</div>
                    <div className="text-xs text-[#64748B] mt-0.5">Wallet Escrow</div>
                  </div>
                  <div>
                    <div className="text-xl font-bold text-[#0F172A] tabular-nums">Sample</div>
                    <div className="text-xs text-[#64748B] mt-0.5">80G Tax Receipt</div>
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
          <section className="border-b border-[#E2E8F0] bg-[#F8FAFC]">
            <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-5 flex flex-col md:flex-row items-center justify-between gap-4">
              <span className="text-[11px] font-mono uppercase tracking-widest text-[#64748B]">
                Active Hospital Billing Nodes
              </span>
              <div className="flex flex-wrap items-center justify-center gap-x-8 gap-y-2">
                {partnerHospitals.slice(0, 5).map((hospital) => (
                  <span key={hospital} className="inline-flex items-center gap-1.5 text-xs font-medium text-[#334155]">
                    <Building2 className="w-3.5 h-3.5 text-[#0F766E] shrink-0" />
                    <span>{hospital}</span>
                  </span>
                ))}
              </div>
            </div>
          </section>
        )}

        {/* Active Cases Showcase */}
        <section id="cases" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 sm:py-20 border-b border-[#E2E8F0]">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-8 sm:mb-10">
            <div>
              <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#0F172A]">
                Active Patient Campaigns
              </h2>
              <p className="text-sm text-[#64748B] mt-1">
                {isUsingDemo
                  ? 'Showing demo patient cases until live appeals are published in Firestore.'
                  : 'Select any campaign to inspect milestone escrow progress, donor ledger, and donate without logging in.'}
              </p>
            </div>
            <Link
              href="/dashboard"
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#0F766E] hover:text-[#115E59] shrink-0"
            >
              <span>Manage in Console ({campaigns.length})</span>
              <ChevronRight className="w-4 h-4" />
            </Link>
          </div>

          {isLoading ? (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {[0, 1, 2].map((i) => (
                <div key={i} className="surface-card rounded-xl p-6 h-64 animate-pulse bg-[#F8FAFC]" />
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

                return (
                  <div
                    key={c.id || idx}
                    className="surface-card surface-card-hover rounded-xl p-5 sm:p-6 flex flex-col justify-between space-y-5"
                  >
                    <div className="space-y-3">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-medium text-[#475569] truncate">{c.disease}</span>
                        {isVerified ? (
                          <span className="inline-flex items-center gap-1 text-[#059669] font-semibold shrink-0">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Verified
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-amber-700 font-medium shrink-0">
                            <Clock className="w-3.5 h-3.5" />
                            Pending
                          </span>
                        )}
                      </div>

                      <Link href={campaignHref} className="block group">
                        <h3 className="font-semibold text-base text-[#0F172A] group-hover:text-[#0F766E] transition-colors leading-snug line-clamp-2">
                          {c.title}
                        </h3>
                      </Link>

                      <p className="text-xs text-[#64748B] flex items-center gap-1.5">
                        <Building2 className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">{c.hospitalName}</span>
                      </p>
                    </div>

                    <div className="space-y-4">
                      <div>
                        <div className="flex justify-between text-xs font-semibold text-[#0F172A] mb-1.5 tabular-nums">
                          <span>₹{safeRaised.toLocaleString()}</span>
                          <span className="text-[#64748B] font-normal">
                            of ₹{safeTarget.toLocaleString()} ({pct}%)
                          </span>
                        </div>
                        <div className="w-full bg-[#F1F5F9] h-2 rounded-full overflow-hidden">
                          <div className="bg-[#0F766E] h-full rounded-full" style={{ width: `${pct}%` }} />
                        </div>
                        <div className="flex justify-between text-[11px] text-[#64748B] mt-2">
                          <span>{c.daysLeft} days remaining</span>
                          <span className="font-mono text-[#0F766E]">{trust}% Audit Score</span>
                        </div>
                      </div>

                      <Link
                        href={campaignHref}
                        className="w-full min-h-[44px] py-2.5 px-4 rounded-lg border border-[#E2E8F0] hover:border-[#0F766E] hover:bg-[#F0FDFA] hover:text-[#0F766E] text-[#0F172A] text-xs font-semibold transition-colors flex items-center justify-center gap-1.5"
                      >
                        <span>View Campaign &amp; Donate</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </Link>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* How It Works — Editorial Top-Ruled Layout */}
        <section id="how-it-works" className="bg-[#F8FAFC] border-b border-[#E2E8F0]">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 sm:py-20">
            <div className="max-w-2xl mb-10 sm:mb-12">
              <p className="text-xs font-mono uppercase tracking-widest text-[#0F766E] font-semibold">
                Escrow Architecture
              </p>
              <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#0F172A] mt-2">
                How funds move from donor to hospital (30% / 40% / 30%)
              </h2>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-8 sm:gap-10">
              {ESCROW_STAGES.map((stage) => (
                <div key={stage.index} className="border-t-2 border-[#0F766E] pt-5 space-y-2.5">
                  <span className="text-xs font-mono font-semibold text-[#0F766E]">{stage.index}</span>
                  <h3 className="text-base font-semibold text-[#0F172A]">{stage.title}</h3>
                  <p className="text-sm text-[#475569] leading-relaxed">{stage.body}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Live Platform Metrics & Governance */}
        <section id="metrics" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 sm:py-20">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
            <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-6">
              <div className="surface-card rounded-xl p-6 space-y-4">
                <div className="flex items-center justify-between text-xs text-[#64748B]">
                  <span>Total Raised Across Cases</span>
                  <span className="font-mono text-[#0F766E] font-semibold">{fundingProgress}%</span>
                </div>
                <div className="text-3xl font-bold text-[#0F172A] tabular-nums">
                  ₹{totalRaised.toLocaleString()}
                </div>
                <div className="w-full bg-[#F1F5F9] h-1.5 rounded-full overflow-hidden">
                  <div className="bg-[#0F766E] h-full rounded-full" style={{ width: `${fundingProgress}%` }} />
                </div>
                <p className="text-xs text-[#64748B] tabular-nums">
                  {uniqueDonorsCount} public donors &middot; Goal ₹{totalTarget.toLocaleString()}
                </p>
              </div>

              <div className="surface-card rounded-xl p-6 space-y-4">
                <div className="flex items-center justify-between text-xs text-[#64748B]">
                  <span>Hospital Verification</span>
                  <span className="font-mono text-[#059669] font-semibold">Live</span>
                </div>
                <div className="text-3xl font-bold text-[#0F172A] tabular-nums">{verificationRate}%</div>
                <div className="w-full bg-[#F1F5F9] h-1.5 rounded-full overflow-hidden">
                  <div className="bg-[#059669] h-full rounded-full" style={{ width: `${verificationRate}%` }} />
                </div>
                <p className="text-xs text-[#64748B] tabular-nums">
                  {totalVerified} of {campaigns.length} active appeals verified
                </p>
              </div>
            </div>

            <div className="lg:col-span-5 space-y-4">
              <h2 className="text-xl font-bold text-[#0F172A]">Clinical Governance &amp; Disclosures</h2>
              <div className="divide-y divide-[#E2E8F0] border-y border-[#E2E8F0]">
                {[
                  {
                    icon: FileCheck2,
                    label: 'ICD-10 Clinical Verification',
                    desc: 'Prescriptions and hospital cost estimates are checked privately before verification.',
                  },
                  {
                    icon: Lock,
                    label: '30% / 40% / 30% Wallet Smart Escrow',
                    desc: 'Web3 wallet donations release in three verified stages; Razorpay payments are not held by the smart contract.',
                  },
                  {
                    icon: ReceiptText,
                    label: 'Sample 80G Tax Receipts',
                    desc: 'Generated 80G receipts are labelled as sample certificates unless issued by a registered organisation.',
                  },
                  {
                    icon: ShieldCheck,
                    label: 'Hospital Authority Sign-Off',
                    desc: 'Direct billing node confirmation for each on-chain milestone tranche.',
                  },
                ].map((item) => {
                  const Icon = item.icon;
                  return (
                    <div key={item.label} className="py-3.5 flex items-start gap-3">
                      <Icon className="w-4 h-4 text-[#0F766E] shrink-0 mt-0.5" />
                      <div>
                        <div className="text-sm font-medium text-[#0F172A]">{item.label}</div>
                        <div className="text-xs text-[#64748B] mt-0.5 leading-relaxed">{item.desc}</div>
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
      <footer className="border-t border-[#E2E8F0] bg-[#F8FAFC]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 grid grid-cols-1 md:grid-cols-4 gap-8 text-xs">
          <div className="md:col-span-2 space-y-3">
            <span className="font-bold text-sm text-[#0F172A] block">MediTrust</span>
            <p className="text-[#64748B] max-w-md leading-relaxed">
              Verified medical crowdfunding connecting patients, hospitals, and donors. Wallet donations follow 30% / 40% / 30% smart contract milestone escrow; Razorpay payments are not held by the smart contract.
            </p>
          </div>

          <div className="space-y-2.5">
            <span className="font-semibold text-[#0F172A] block">Platform</span>
            <ul className="space-y-2 text-[#64748B]">
              <li><a href="#cases" className="hover:text-[#0F172A]">Active Cases</a></li>
              <li><Link href="/dashboard" className="hover:text-[#0F172A]">Clinical Console</Link></li>
              <li><Link href="/login" className="hover:text-[#0F172A]">Sign In</Link></li>
            </ul>
          </div>

          <div className="space-y-2.5">
            <span className="font-semibold text-[#0F172A] block">Compliance</span>
            <ul className="space-y-2 text-[#64748B]">
              <li><a href="#how-it-works" className="hover:text-[#0F172A]">30/40/30 Escrow Model</a></li>
              <li><a href="#metrics" className="hover:text-[#0F172A]">Live Metrics</a></li>
              <li><span>Sample 80G Tax Receipts</span></li>
            </ul>
          </div>
        </div>

        <div className="border-t border-[#E2E8F0] py-5">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-[#64748B]">
            <p>&copy; {new Date().getFullYear()} MediTrust. All rights reserved.</p>
            <span className="font-mono text-[11px]">30% / 40% / 30% Wallet Escrow &middot; Sample 80G</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
