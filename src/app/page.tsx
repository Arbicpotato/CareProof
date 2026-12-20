'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import { motion, AnimatePresence, useScroll, useTransform } from 'framer-motion';
import { collection, onSnapshot } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import {
  Campaign,
  Donor,
  calculateTrustScore,
} from '@/lib/db';
import { DEMO_CAMPAIGNS, type PublicCampaign } from '@/lib/demoCampaigns';
import { Logo, LogoMark } from '@/components/brand/Logo';
import { useBrand } from '@/components/brand/BrandShell';
import { Reveal, CountUp, GrowBar } from '@/components/motion/Reveal';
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
        <div className="w-7 h-7 border-2 border-[#0A8571] border-t-transparent rounded-full animate-spin mx-auto" />
        <p className="text-xs font-mono text-[#64748B]">Loading 3D Clinical Twin...</p>
      </div>
    </div>
  ),
});

const easeOutExpo = [0.22, 1, 0.36, 1] as const;

const heroStagger = {
  hidden: {},
  show: { transition: { staggerChildren: 0.09, delayChildren: 0.15 } },
};
const heroItem = {
  hidden: { opacity: 0, y: 18 },
  show: { opacity: 1, y: 0, transition: { duration: 0.6, ease: easeOutExpo } },
};

const RELEASE_STAGES = [
  {
    index: '01',
    title: 'Hospital Verification First',
    body: 'Admission records and treatment estimates are reviewed by the hospital before milestone releases can be recorded.',
  },
  {
    index: '02',
    title: 'Payments Through Razorpay',
    body: 'UPI and card payments are processed by Razorpay and are not held in escrow. Each donation gets a sample receipt, not a tax certificate.',
  },
  {
    index: '03',
    title: 'Three-Stage Release (30% / 40% / 30%)',
    body: 'Staff record releases in three stages: 30% on admission, 40% during surgery/therapy, and 30% at discharge.',
  },
];

export default function CareProofLanding() {
  const [liveCampaigns, setLiveCampaigns] = useState<PublicCampaign[]>([]);
  const [donors, setDonors] = useState<Donor[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const { ready } = useBrand();
  const heroRef = useRef<HTMLElement>(null);
  const { scrollYProgress } = useScroll({ target: heroRef, offset: ['start start', 'end start'] });
  const markY = useTransform(scrollYProgress, [0, 1], [0, 120]);
  const markOpacity = useTransform(scrollYProgress, [0, 0.8], [1, 0]);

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
    <div className="min-h-screen bg-[#FFFFFF] text-[#0E1C31] flex flex-col overflow-x-clip">
      {/* Clean Editorial Header */}
      <motion.header
        initial={{ y: -64, opacity: 0 }}
        animate={ready ? { y: 0, opacity: 1 } : { y: -64, opacity: 0 }}
        transition={{ duration: 0.6, delay: 0.1, ease: easeOutExpo }}
        className="sticky top-0 z-40 w-full bg-white/75 backdrop-blur-xl border-b border-[#E2E8F0]/80"
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
          <Link href="/" className="flex items-center shrink-0" aria-label="CareProof home">
            <Logo markSize={26} />
          </Link>

          <nav aria-label="Primary navigation" className="hidden md:flex items-center gap-8 text-[13px] font-medium text-[#475569]">
            <a href="#cases" className="hover:text-[#0E1C31] transition-colors">
              Active Cases
            </a>
            <a href="#how-it-works" className="hover:text-[#0E1C31] transition-colors">
              How It Works
            </a>
            <a href="#metrics" className="hover:text-[#0E1C31] transition-colors">
              Transparency
            </a>
            <Link href="/dashboard" className="hover:text-[#0E1C31] transition-colors">
              Console
            </Link>
          </nav>

          <div className="flex items-center gap-2.5 shrink-0">
            <Link
              href="/login"
              className="hidden sm:inline-flex px-3.5 py-2 rounded-lg text-[13px] font-medium text-[#334155] hover:text-[#0E1C31] hover:bg-[#F1F5F9] transition-colors"
            >
              Sign in
            </Link>
            <a
              href="#cases"
              className="sheen min-h-[40px] px-4 py-2 rounded-lg bg-[#0E1C31] hover:bg-[#16294a] text-white text-[13px] font-semibold shadow-sm shadow-[#0E1C31]/20 transition-all inline-flex items-center gap-1.5"
            >
              <span>Browse Cases</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </a>
            <button
              type="button"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              aria-label="Toggle navigation menu"
              aria-expanded={mobileMenuOpen}
              className="md:hidden min-w-[40px] min-h-[40px] p-2 rounded-lg border border-[#E2E8F0] text-[#0E1C31] flex items-center justify-center cursor-pointer"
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
                  Release Stages (30/40/30)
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
                  className="block px-3 py-2.5 rounded-lg text-[#0A8571] font-semibold"
                >
                  Sign in / Register
                </Link>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </motion.header>

      <main className="flex-1">
        {/* Hero */}
        <section ref={heroRef} className="relative overflow-hidden border-b border-[#E2E8F0] bg-grid-clinical">
          <div aria-hidden="true" className="pointer-events-none absolute inset-0">
            <div className="animate-drift absolute -right-24 -top-24 h-[420px] w-[420px] rounded-full bg-[#0FA38A]/15 blur-3xl" />
            <div className="animate-drift absolute -bottom-32 -left-16 h-[360px] w-[360px] rounded-full bg-[#0E1C31]/[0.06] blur-3xl [animation-delay:-6s]" />
            <motion.div style={{ y: markY, opacity: markOpacity }} className="absolute right-[-60px] top-10 hidden lg:block">
              <LogoMark size={420} ringColor="#0E1C31" checkColor="#0FA38A" className="opacity-[0.045]" />
            </motion.div>
          </div>
          <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 sm:py-16 lg:py-24">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-14 items-center">
              <motion.div
                variants={heroStagger}
                initial="hidden"
                animate={ready ? 'show' : 'hidden'}
                className="lg:col-span-5 space-y-6"
              >
                <motion.div variants={heroItem} className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#F0FDFA] border border-[#99F6E4] text-[11px] font-mono uppercase tracking-wider text-[#0A8571] font-semibold">
                  <span className="relative w-1.5 h-1.5 rounded-full bg-[#0FA38A] pulse-ring" />
                  <span>Verified Medical Crowdfunding</span>
                </motion.div>

                <motion.h1 variants={heroItem} className="text-4xl sm:text-[52px] font-semibold tracking-[-0.03em] text-[#0E1C31] leading-[1.05]">
                  Medical crowdfunding, <span className="text-gradient-brand">proven</span> at every clinical milestone.
                </motion.h1>

                <motion.p variants={heroItem} className="text-[15px] text-[#475569] leading-relaxed max-w-lg">
                  CareProof audits hospital admission records with Gemini Vision + RAG and tracks every rupee across three clinical treatment stages.
                </motion.p>

                <motion.div variants={heroItem} className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-3 pt-1">
                  <a
                    href="#cases"
                    className="sheen min-h-[46px] px-5 py-3 rounded-xl bg-[#0E1C31] hover:bg-[#16294a] text-white text-sm font-semibold shadow-lg shadow-[#0E1C31]/20 transition-all hover:-translate-y-0.5 inline-flex items-center justify-center gap-2"
                  >
                    <span>Browse Active Cases</span>
                    <ArrowRight className="w-4 h-4" />
                  </a>
                  <Link
                    href="/login"
                    className="min-h-[46px] px-5 py-3 rounded-xl bg-white hover:bg-[#F8FAFC] text-[#0E1C31] border border-[#E2E8F0] shadow-2xs text-sm font-medium transition-all inline-flex items-center justify-center"
                  >
                    Hospital / Patient Sign In
                  </Link>
                </motion.div>

                <motion.div variants={heroItem} className="grid grid-cols-3 gap-4 sm:gap-6 pt-7 border-t border-[#E2E8F0] max-w-md">
                  <div>
                    <div className="text-2xl font-semibold font-display text-[#0E1C31] tabular-nums"><CountUp to={averageTrust} suffix="%" /></div>
                    <div className="text-xs text-[#64748B] mt-0.5">Avg. Audit Score</div>
                  </div>
                  <div>
                    <div className="text-2xl font-semibold font-display text-[#0E1C31] tabular-nums">30/40/30</div>
                    <div className="text-xs text-[#64748B] mt-0.5">Release Stages</div>
                  </div>
                  <div>
                    <div className="text-2xl font-semibold font-display text-[#0E1C31] tabular-nums">Sample</div>
                    <div className="text-xs text-[#64748B] mt-0.5">Tax Receipt</div>
                  </div>
                </motion.div>
              </motion.div>

              <motion.div
                initial={{ opacity: 0, y: 24, scale: 0.97 }}
                animate={ready ? { opacity: 1, y: 0, scale: 1 } : { opacity: 0, y: 24, scale: 0.97 }}
                transition={{ duration: 0.8, delay: 0.35, ease: easeOutExpo }}
                className="relative lg:col-span-7 min-w-0"
              >
                <div className="animate-float pointer-events-none absolute -top-5 right-6 z-10 hidden md:flex items-center gap-2 rounded-xl border border-[#E2E8F0] bg-white/90 px-3 py-2 shadow-lg shadow-[#0E1C31]/10 backdrop-blur">
                  <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#0FA38A]/15"><CheckCircle2 className="h-3.5 w-3.5 text-[#0A8571]" /></span>
                  <span className="text-[11px] font-semibold text-[#0E1C31]">Hospital verified</span>
                </div>
                <div className="animate-float-slow pointer-events-none absolute -bottom-5 left-8 z-10 hidden md:flex items-center gap-2 rounded-xl border border-[#E2E8F0] bg-white/90 px-3 py-2 shadow-lg shadow-[#0E1C31]/10 backdrop-blur [animation-delay:-3s]">
                  <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#0E1C31]/10"><Lock className="h-3.5 w-3.5 text-[#0E1C31]" /></span>
                  <span className="text-[11px] font-semibold text-[#0E1C31]">Stage 2 · 40% locked</span>
                </div>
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
              <span className="text-[11px] font-mono uppercase tracking-widest text-[#64748B] shrink-0">
                Active Hospital Billing Nodes
              </span>
              <div className="marquee relative min-w-0 flex-1 overflow-hidden [mask-image:linear-gradient(90deg,transparent,#000_12%,#000_88%,transparent)]">
                <div className="marquee-track flex items-center gap-10">
                  {[...partnerHospitals, ...partnerHospitals, ...partnerHospitals, ...partnerHospitals].map((hospital, i) => (
                    <span key={`${hospital}-${i}`} className="inline-flex items-center gap-1.5 text-xs font-medium text-[#334155] whitespace-nowrap">
                      <Building2 className="w-3.5 h-3.5 text-[#0A8571] shrink-0" />
                      <span>{hospital}</span>
                    </span>
                  ))}
                </div>
              </div>
            </div>
          </section>
        )}

        {/* Active Cases Showcase */}
        <section id="cases" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 sm:py-20 border-b border-[#E2E8F0]">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-8 sm:mb-10">
            <div>
              <h2 className="text-2xl sm:text-3xl font-semibold tracking-tight text-[#0E1C31]">
                Active Patient Campaigns
              </h2>
              <p className="text-sm text-[#64748B] mt-1">
                {isUsingDemo
                  ? 'Showing demo patient cases until live appeals are published in Firestore.'
                  : 'Select any campaign to inspect milestone progress, donor ledger, and donate without logging in.'}
              </p>
            </div>
            <Link
              href="/dashboard"
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#0A8571] hover:text-[#076B5B] shrink-0"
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
                  <motion.div
                    key={c.id || idx}
                    initial={{ opacity: 0, y: 28 }}
                    whileInView={{ opacity: 1, y: 0 }}
                    viewport={{ once: true, margin: '-40px' }}
                    transition={{ duration: 0.6, delay: (idx % 3) * 0.09, ease: easeOutExpo }}
                    className="surface-card surface-card-hover rounded-2xl p-5 sm:p-6 flex flex-col justify-between space-y-5"
                  >
                    <div className="space-y-3">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-medium text-[#475569] truncate">{c.disease}</span>
                        {isVerified ? (
                          <span className="inline-flex items-center gap-1 text-[#0FA38A] font-semibold shrink-0">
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
                        <h3 className="font-semibold text-base text-[#0E1C31] group-hover:text-[#0A8571] transition-colors leading-snug line-clamp-2">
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
                        <div className="flex justify-between text-xs font-semibold text-[#0E1C31] mb-1.5 tabular-nums">
                          <span>₹{safeRaised.toLocaleString()}</span>
                          <span className="text-[#64748B] font-normal">
                            of ₹{safeTarget.toLocaleString()} ({pct}%)
                          </span>
                        </div>
                        <GrowBar percent={pct} className="h-2" barClassName="bg-gradient-to-r from-[#0A8571] to-[#0FA38A]" delay={(idx % 3) * 0.09} />
                        <div className="flex justify-between text-[11px] text-[#64748B] mt-2">
                          <span>{c.daysLeft} days remaining</span>
                          <span className="font-mono text-[#0A8571]">{trust}% Audit Score</span>
                        </div>
                      </div>

                      <Link
                        href={campaignHref}
                        className="w-full min-h-[44px] py-2.5 px-4 rounded-lg border border-[#E2E8F0] hover:border-[#0A8571] hover:bg-[#F0FDFA] hover:text-[#0A8571] text-[#0E1C31] text-xs font-semibold transition-colors flex items-center justify-center gap-1.5"
                      >
                        <span>View Campaign &amp; Donate</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </Link>
                    </div>
                  </motion.div>
                );
              })}
            </div>
          )}
        </section>

        {/* How It Works — Editorial Top-Ruled Layout */}
        <section id="how-it-works" className="bg-[#F8FAFC] border-b border-[#E2E8F0]">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 sm:py-20">
            <div className="max-w-2xl mb-10 sm:mb-12">
              <p className="text-xs font-mono uppercase tracking-widest text-[#0A8571] font-semibold">
                How It Works
              </p>
              <h2 className="text-2xl sm:text-3xl font-semibold tracking-tight text-[#0E1C31] mt-2">
                How funds move from donor to hospital (30% / 40% / 30%)
              </h2>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-8 sm:gap-10">
              {RELEASE_STAGES.map((stage) => (
                <Reveal key={stage.index} delay={Number(stage.index) * 0.08 - 0.08} className="group relative border-t-2 border-[#E2E8F0] pt-5 space-y-2.5">
                  <motion.span
                    aria-hidden="true"
                    className="absolute -top-[2px] left-0 h-[2px] w-full origin-left bg-[#0A8571]"
                    initial={{ scaleX: 0 }}
                    whileInView={{ scaleX: 1 }}
                    viewport={{ once: true }}
                    transition={{ duration: 0.9, delay: Number(stage.index) * 0.2, ease: easeOutExpo }}
                  />
                  <span className="text-xs font-mono font-semibold text-[#0A8571]">{stage.index}</span>
                  <h3 className="text-base font-semibold text-[#0E1C31]">{stage.title}</h3>
                  <p className="text-sm text-[#475569] leading-relaxed">{stage.body}</p>
                </Reveal>
              ))}
            </div>
          </div>
        </section>

        {/* Live Platform Metrics & Governance */}
        <section id="metrics" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 sm:py-20">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
            <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-6">
              <Reveal className="surface-card surface-card-hover rounded-2xl p-6 space-y-4">
                <div className="flex items-center justify-between text-xs text-[#64748B]">
                  <span>Total Raised Across Cases</span>
                  <span className="font-mono text-[#0A8571] font-semibold">{fundingProgress}%</span>
                </div>
                <div className="text-3xl font-semibold font-display text-[#0E1C31] tabular-nums">
                  <CountUp to={totalRaised} prefix="₹" />
                </div>
                <GrowBar percent={fundingProgress} className="h-1.5" />
                <p className="text-xs text-[#64748B] tabular-nums">
                  {uniqueDonorsCount} public donors &middot; Goal ₹{totalTarget.toLocaleString()}
                </p>
              </Reveal>

              <Reveal className="surface-card surface-card-hover rounded-2xl p-6 space-y-4">
                <div className="flex items-center justify-between text-xs text-[#64748B]">
                  <span>Hospital Verification</span>
                  <span className="font-mono text-[#0FA38A] font-semibold">Live</span>
                </div>
                <div className="text-3xl font-semibold font-display text-[#0E1C31] tabular-nums"><CountUp to={verificationRate} suffix="%" /></div>
                <GrowBar percent={verificationRate} className="h-1.5" barClassName="bg-[#0FA38A]" />
                <p className="text-xs text-[#64748B] tabular-nums">
                  {totalVerified} of {campaigns.length} active appeals verified
                </p>
              </Reveal>
            </div>

            <div className="lg:col-span-5 space-y-4">
              <h2 className="text-xl font-semibold text-[#0E1C31]">Clinical Governance &amp; Disclosures</h2>
              <div className="divide-y divide-[#E2E8F0] border-y border-[#E2E8F0]">
                {[
                  { icon: FileCheck2, label: 'ICD-10 Document Auditing', desc: 'Prescriptions and bills cross-checked before publishing.' },
                  { icon: Lock, label: 'Milestone Tracking', desc: 'Releases are recorded in three treatment stages.' },
                  { icon: ReceiptText, label: 'Sample Receipts', desc: 'For reference only; not valid for tax claims.' },
                  { icon: ShieldCheck, label: 'Hospital Authority Sign-Off', desc: 'Direct billing node confirmation for each tranche.' },
                ].map((item, idx) => {
                  const Icon = item.icon;
                  return (
                    <Reveal key={item.label} delay={0.06 * idx} y={14} className="py-3.5 flex items-start gap-3.5">
                      <div className="w-8 h-8 rounded-lg bg-[#F0FDFA] border border-[#CCFBF1] flex items-center justify-center shrink-0 mt-0.5">
                        <Icon className="w-4 h-4 text-[#0A8571]" />
                      </div>
                      <div>
                        <div className="text-sm font-semibold text-[#0E1C31]">{item.label}</div>
                        <div className="text-xs text-[#64748B] mt-0.5 leading-relaxed">{item.desc}</div>
                      </div>
                    </Reveal>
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
            <Logo markSize={22} textClassName="text-[17px]" />
            <p className="text-[#64748B] max-w-md leading-relaxed">
              Verified medical crowdfunding connecting patients, hospitals, and donors. Funds are released in 30% / 40% / 30% stages, tracked by the platform.
            </p>
          </div>

          <div className="space-y-2.5">
            <span className="font-semibold text-[#0E1C31] block">Platform</span>
            <ul className="space-y-2 text-[#64748B]">
              <li><a href="#cases" className="hover:text-[#0E1C31]">Active Cases</a></li>
              <li><Link href="/dashboard" className="hover:text-[#0E1C31]">Clinical Console</Link></li>
              <li><Link href="/login" className="hover:text-[#0E1C31]">Sign In</Link></li>
            </ul>
          </div>

          <div className="space-y-2.5">
            <span className="font-semibold text-[#0E1C31] block">Compliance</span>
            <ul className="space-y-2 text-[#64748B]">
              <li><a href="#how-it-works" className="hover:text-[#0E1C31]">30/40/30 Release Stages</a></li>
              <li><a href="#metrics" className="hover:text-[#0E1C31]">Live Metrics</a></li>
              <li><span>Sample Receipts</span></li>
            </ul>
          </div>
        </div>

        <div className="border-t border-[#E2E8F0] py-5">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-[#64748B]">
            <p>&copy; {new Date().getFullYear()} CareProof. All rights reserved.</p>
            <span className="font-mono text-[11px]">ICD-10 &middot; AI Audit &middot; 3-Stage Tracking</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
