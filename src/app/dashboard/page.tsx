"use client";

import { Logo } from '@/components/brand/Logo';
import { useBrand } from '@/components/brand/BrandShell';
import React, { useState, useEffect, useCallback } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { onAuthStateChanged, signOut } from "firebase/auth";
import { motion, AnimatePresence } from "framer-motion";
import { ShieldCheck, Sparkles, CheckCircle2, AlertTriangle, X, Menu, LogOut } from "lucide-react";
import { doc, getDoc } from "firebase/firestore";
import { auth, db } from "@/lib/firebase";
import { calculateTrustScore } from "@/lib/db";
import { DashboardUser, STAFF_TABS, TabId } from "@/components/dashboard/types";
import { ALL_TABS, NAV_GROUPS, getDefaultTabForRole } from "@/components/dashboard/nav";
import { useDashboardData } from "@/components/dashboard/useDashboardData";
import type { AppealPrefill } from "@/components/dashboard/PatientAppealTab";

const TabLoader = () => (
  <div className="surface-card rounded-2xl p-8 animate-pulse space-y-4">
    <div className="h-5 w-48 bg-[#E2E8F0] rounded-lg" />
    <div className="h-4 w-72 bg-[#F1F5F9] rounded-lg" />
    <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2">
      <div className="h-28 bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl" />
      <div className="h-28 bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl" />
      <div className="h-28 bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl" />
    </div>
  </div>
);

const DonorFeedTab = dynamic(() => import("@/components/dashboard/DonorFeedTab"), { ssr: false, loading: TabLoader });
const PatientAppealTab = dynamic(() => import("@/components/dashboard/PatientAppealTab"), { ssr: false, loading: TabLoader });
const AiTriageTab = dynamic(() => import("@/components/dashboard/AiTriageTab"), { ssr: false, loading: TabLoader });
const AdminVerificationTab = dynamic(() => import("@/components/dashboard/AdminVerificationTab"), { ssr: false, loading: TabLoader });
const CsrPoolsTab = dynamic(() => import("@/components/dashboard/CsrPoolsTab"), { ssr: false, loading: TabLoader });
const ReceiptsVaultTab = dynamic(() => import("@/components/dashboard/ReceiptsVaultTab"), { ssr: false, loading: TabLoader });
const LeaderboardTab = dynamic(() => import("@/components/dashboard/LeaderboardTab"), { ssr: false, loading: TabLoader });
const AmbulanceDispatchTab = dynamic(() => import("@/components/dashboard/AmbulanceDispatchTab"), { ssr: false, loading: TabLoader });
const CareServicesTab = dynamic(() => import("@/components/dashboard/CareServicesTab"), { ssr: false, loading: TabLoader });
const MedicineRemindersTab = dynamic(() => import("@/components/dashboard/MedicineRemindersTab"), { ssr: false, loading: TabLoader });
const HealthPassportTab = dynamic(() => import("@/components/dashboard/HealthPassportTab"), { ssr: false, loading: TabLoader });
const DoctorWorkspaceTab = dynamic(() => import("@/components/dashboard/DoctorWorkspaceTab"), { ssr: false, loading: TabLoader });
const LabPortalTab = dynamic(() => import("@/components/dashboard/LabPortalTab"), { ssr: false, loading: TabLoader });
const PharmacyPortalTab = dynamic(() => import("@/components/dashboard/PharmacyPortalTab"), { ssr: false, loading: TabLoader });
const NurseStationTab = dynamic(() => import("@/components/dashboard/NurseStationTab"), { ssr: false, loading: TabLoader });
const BillingInsuranceTab = dynamic(() => import("@/components/dashboard/BillingInsuranceTab"), { ssr: false, loading: TabLoader });
const ReceptionDeskTab = dynamic(() => import("@/components/dashboard/ReceptionDeskTab"), { ssr: false, loading: TabLoader });

export default function DashboardPage() {
  const { navigate } = useBrand();
  const [user, setUser] = useState<DashboardUser | null>(null);
  const [activeTab, setActiveTab] = useState<TabId>("donor");
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [appealPrefill, setAppealPrefill] = useState<AppealPrefill | null>(null);
  const [toast, setToast] = useState<{ message: string; type: "success" | "error" | "info" } | null>(null);

  useEffect(
    () =>
      onAuthStateChanged(auth, async (u) => {
        if (!u) {
          navigate("/login");
          return;
        }
        const { role } = (await u.getIdTokenResult()).claims;
        let resolvedRole = typeof role === "string" ? role : "";
        if (!resolvedRole) {
          const userSnap = await getDoc(doc(db, "users", u.uid)).catch(() => null);
          const docRole = userSnap?.data()?.role;
          resolvedRole = typeof docRole === "string" ? docRole : "patient";
        }
        const isStaffRole = [
          "admin",
          "doctor",
          "nurse",
          "receptionist",
          "lab_staff",
          "pharmacist",
          "billing_staff",
          "emergency_staff",
          "super_admin",
        ].includes(resolvedRole);
        setUser({ uid: u.uid, email: u.email, role: resolvedRole, staff: isStaffRole });

        const allowedTabs = ALL_TABS.filter((t) => {
          if (t.roles) return t.roles.includes(resolvedRole as import("@/lib/db").UserRole);
          return isStaffRole || !STAFF_TABS.includes(t.id);
        }).map((t) => t.id);

        const requestedTab =
          typeof window !== "undefined"
            ? (new URLSearchParams(window.location.search).get("tab") as TabId | null)
            : null;

        if (requestedTab && allowedTabs.includes(requestedTab)) {
          setActiveTab(requestedTab);
        } else {
          setActiveTab(getDefaultTabForRole(resolvedRole));
        }
      }),
    [navigate]
  );

  const showToast = useCallback((message: string, type: "success" | "error" | "info" = "info") => {
    setToast({ message, type });
    setTimeout(() => setToast((prev) => (prev?.message === message ? null : prev)), 4500);
  }, []);

  const { campaigns, donors, logs, receipts, csrPools, ambulances, hospitals, notifications } = useDashboardData(user);

  const visibleGroups = NAV_GROUPS.map((g) => ({
    ...g,
    items: g.items.filter((t) => {
      if (t.roles && user?.role) {
        return t.roles.includes(user.role as import("@/lib/db").UserRole);
      }
      return user?.staff || !STAFF_TABS.includes(t.id);
    }),
  })).filter((g) => g.items.length > 0);

  const totalRaised = campaigns.reduce((acc, c) => acc + c.raisedAmount, 0);
  const totalTarget = campaigns.reduce((acc, c) => acc + c.targetAmount, 0);
  const fundingProgress = totalTarget > 0 ? Math.min(100, Math.round((totalRaised / totalTarget) * 100)) : 0;
  const totalVerified = campaigns.filter((c) => c.isHospitalVerified).length;
  const uniqueDonorsCount = new Set(donors.map((d) => d.name)).size;
  const averageTrust = campaigns.length
    ? Math.round(campaigns.reduce((acc, c) => acc + (c.aiTrustScore || calculateTrustScore(c)), 0) / campaigns.length)
    : 0;
  const activeTabMeta = ALL_TABS.find((t) => t.id === activeTab) || ALL_TABS[0];

  const kpis = [
    { label: "Total Raised", value: `₹${totalRaised.toLocaleString()}`, sub: `${fundingProgress}%`, subCls: "font-mono text-[#0A8571]" },
    { label: "Verified Cases", value: String(totalVerified), sub: "Hospital Signed", subCls: "text-[#0FA38A] font-medium" },
    { label: "Active Supporters", value: String(uniqueDonorsCount), sub: "Verified", subCls: "text-[#64748B] font-medium" },
    { label: "Avg. Trust Index", value: `${averageTrust}%`, sub: "AI Audited", subCls: "text-[#0FA38A] font-medium" },
  ];

  const renderSidebarNav = (closeOnClick = false) =>
    visibleGroups.map((group) => (
      <div key={group.group} className="space-y-1">
        <span className="px-3 text-[10px] font-mono font-semibold uppercase tracking-wider text-[#64748B] block mb-2">
          {group.group}
        </span>
        {group.items.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                setActiveTab(tab.id);
                if (closeOnClick) setSidebarOpen(false);
              }}
              className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-[13px] font-medium transition-all cursor-pointer ${
                isActive
                  ? "bg-[#F0FDFA] text-[#0A8571] font-semibold border border-[#CCFBF1] shadow-2xs"
                  : "text-[#475569] hover:bg-[#F8FAFC] hover:text-[#0E1C31] border border-transparent"
              }`}
            >
              <Icon className={`w-4 h-4 shrink-0 ${isActive ? "text-[#0A8571]" : "text-[#64748B]"}`} />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>
    ));

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-[#0E1C31] antialiased font-sans flex">
      <AnimatePresence>
        {toast && (
          <motion.div
            initial={{ opacity: 0, y: -16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -16 }}
            className="fixed top-20 right-6 z-50 max-w-sm"
          >
            <div
              className={`rounded-xl border px-4 py-3 shadow-lg flex items-center gap-3 text-xs font-medium backdrop-blur-md ${
                toast.type === "success"
                  ? "bg-[#ECFDF5]/95 border-[#A7F3D0] text-[#065F46]"
                  : toast.type === "error"
                    ? "bg-rose-50/95 border-rose-200 text-rose-800"
                    : "bg-white/95 border-[#E2E8F0] text-[#0E1C31]"
              }`}
            >
              {toast.type === "success" ? (
                <CheckCircle2 className="w-4 h-4 shrink-0 text-[#0FA38A]" />
              ) : toast.type === "error" ? (
                <AlertTriangle className="w-4 h-4 shrink-0 text-rose-600" />
              ) : (
                <Sparkles className="w-4 h-4 shrink-0 text-[#0A8571]" />
              )}
              <span className="flex-1 leading-snug">{toast.message}</span>
              <button type="button" onClick={() => setToast(null)} className="text-current/60 hover:text-current cursor-pointer">
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:fixed lg:inset-y-0 bg-white border-r border-[#E2E8F0] z-40">
        <div className="h-16 px-5 flex items-center border-b border-[#E2E8F0]">
          <Link href="/" className="flex items-center gap-2.5">
            <Logo markSize={26} />
          </Link>
        </div>
        <nav className="flex-1 px-3 py-5 space-y-6 overflow-y-auto">{renderSidebarNav()}</nav>
        <div className="p-4 border-t border-[#E2E8F0] space-y-2 text-xs">
          {user?.email && (
            <div className="flex items-center gap-2.5 px-2.5 py-2 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0]">
              <div className="w-7 h-7 rounded-full bg-[#0A8571] text-white text-[11px] font-bold flex items-center justify-center shrink-0 uppercase">
                {user.email.slice(0, 2)}
              </div>
              <div className="min-w-0">
                <p className="text-[11px] font-mono text-[#0E1C31] font-medium truncate" title={user.email}>
                  {user.email}
                </p>
                <span className="text-[10px] font-mono uppercase text-[#0A8571]">{user.role}</span>
              </div>
            </div>
          )}
          <Link href="/" className="block px-3 py-2 rounded-lg text-[#475569] hover:bg-[#F8FAFC] hover:text-[#0E1C31] font-medium">
            Back to Overview
          </Link>
          <button
            type="button"
            onClick={async () => {
              navigate("/login", { variant: "farewell" });
              await signOut(auth);
            }}
            className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-rose-700 hover:bg-rose-50 font-medium cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign Out</span>
          </button>
        </div>
      </aside>

      <AnimatePresence>
        {sidebarOpen && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 z-50 lg:hidden bg-[#0E1C31]/40 backdrop-blur-xs flex">
            <motion.aside initial={{ x: -260 }} animate={{ x: 0 }} exit={{ x: -260 }} transition={{ duration: 0.2 }} className="w-64 bg-white h-full border-r border-[#E2E8F0] flex flex-col">
              <div className="h-16 px-5 flex items-center justify-between border-b border-[#E2E8F0]">
                <Logo markSize={24} />
                <button type="button" onClick={() => setSidebarOpen(false)} className="p-1.5 rounded-lg text-[#64748B] hover:text-[#0E1C31] cursor-pointer">
                  <X className="w-4 h-4" />
                </button>
              </div>
              <nav className="flex-1 px-3 py-5 space-y-6 overflow-y-auto">{renderSidebarNav(true)}</nav>
            </motion.aside>
            <div className="flex-1" onClick={() => setSidebarOpen(false)} />
          </motion.div>
        )}
      </AnimatePresence>

      <div className="flex-1 min-w-0 lg:pl-64 flex flex-col min-h-screen">
        <header className="sticky top-0 z-40 h-16 bg-white/80 backdrop-blur-xl border-b border-[#E2E8F0]/80 px-4 sm:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button type="button" onClick={() => setSidebarOpen(true)} aria-label="Open navigation" className="lg:hidden p-2 rounded-lg border border-[#E2E8F0] text-[#0E1C31] cursor-pointer">
              <Menu className="w-4 h-4" />
            </button>
            <div className="min-w-0">
              <h1 className="text-sm sm:text-base font-bold text-[#0E1C31] truncate">{activeTabMeta.label}</h1>
              <p className="text-[11px] text-[#64748B] hidden sm:block truncate">{activeTabMeta.subtitle}</p>
            </div>
          </div>

          <div className="shrink-0 flex items-center gap-2">
            {user && (
              <span className="px-2.5 py-1 rounded-full bg-[#F1F5F9] border border-[#E2E8F0] text-[11px] font-mono font-semibold uppercase text-[#334155]">
                {user.role}
              </span>
            )}
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#F0FDF4] border border-[#BBF7D0] text-[11px] font-semibold text-[#15803D]">
              <ShieldCheck className="w-3.5 h-3.5" />
              Verified Cases
            </span>
          </div>
        </header>

        <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-8 py-8 space-y-8">
          <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            {kpis.map((k) => (
              <div key={k.label} className="surface-card surface-card-hover rounded-2xl p-4 sm:p-5">
                <span className="text-[11px] font-medium text-[#64748B] block">{k.label}</span>
                <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1 mt-2">
                  <span className="text-xl sm:text-2xl font-bold tracking-tight text-[#0E1C31] tabular-nums">{k.value}</span>
                  <span className={`text-[11px] whitespace-nowrap ${k.subCls}`}>{k.sub}</span>
                </div>
              </div>
            ))}
          </section>

          <div className="min-w-0">
            {activeTab === "donor" && <DonorFeedTab campaigns={campaigns} donors={donors} csrPools={csrPools} showToast={showToast} setActiveTab={setActiveTab} />}
            {activeTab === "patient" && (
              <PatientAppealTab prefill={appealPrefill} onClearPrefill={() => setAppealPrefill(null)} showToast={showToast} setActiveTab={setActiveTab} />
            )}
            {activeTab === "triage" && (
              <AiTriageTab
                hospitals={hospitals}
                onConvertToAppeal={(prefill) => {
                  setAppealPrefill(prefill);
                  setActiveTab("patient");
                }}
              />
            )}
            {activeTab === "admin" && <AdminVerificationTab campaigns={campaigns} logs={logs} notifications={notifications} showToast={showToast} />}
            {activeTab === "csr" && <CsrPoolsTab csrPools={csrPools} showToast={showToast} />}
            {activeTab === "receipts" && <ReceiptsVaultTab receipts={receipts} />}
            {activeTab === "leaderboard" && <LeaderboardTab donors={donors} />}
            {activeTab === "ambulance" && <AmbulanceDispatchTab ambulances={ambulances} hospitals={hospitals} showToast={showToast} />}
            {activeTab === "care" && <CareServicesTab showToast={showToast} />}
            {activeTab === "medicines" && <MedicineRemindersTab showToast={showToast} />}
            {activeTab === "passport" && <HealthPassportTab showToast={showToast} />}
            {activeTab === "doctor_workspace" && <DoctorWorkspaceTab showToast={showToast} />}
            {activeTab === "lab_portal" && <LabPortalTab showToast={showToast} />}
            {activeTab === "pharmacy_portal" && <PharmacyPortalTab showToast={showToast} />}
            {activeTab === "nurse_station" && <NurseStationTab showToast={showToast} />}
            {activeTab === "billing_insurance" && <BillingInsuranceTab showToast={showToast} />}
            {activeTab === "reception_desk" && <ReceptionDeskTab showToast={showToast} />}
          </div>
        </main>

        <footer className="max-w-6xl w-full mx-auto px-4 sm:px-8 py-6 border-t border-[#E2E8F0] flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-[#64748B]">
          <p>&copy; {new Date().getFullYear()} CareProof Clinical Console &middot; 3-Stage Milestone Tracking</p>
          <div className="flex items-center gap-5">
            <Link href="/" className="hover:text-[#0E1C31] transition-colors">Overview</Link>
            <Link href="/login" className="hover:text-[#0E1C31] transition-colors">Portal Sign In</Link>
          </div>
        </footer>
      </div>
    </div>
  );
}
