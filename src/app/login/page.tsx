'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { motion } from 'framer-motion';
import { auth, db } from '@/lib/firebase';
import { doc, getDoc, setDoc } from 'firebase/firestore';
import type { UserProfile, UserRole } from '@/lib/db';
import { getDefaultTabForRole } from '@/components/dashboard/nav';
import {
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  GoogleAuthProvider,
  signInWithPopup,
  User,
} from 'firebase/auth';
import {
  ShieldCheck,
  ArrowLeft,
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  Lock,
  FileCheck2,
  Building2,
} from 'lucide-react';

type Role =
  | 'patient'
  | 'doctor'
  | 'nurse'
  | 'receptionist'
  | 'admin'
  | 'lab_staff'
  | 'pharmacist'
  | 'billing_staff'
  | 'emergency_staff';
type Mode = 'signin' | 'signup';

const PRIMARY_ROLES: Role[] = ['patient', 'doctor', 'admin'];
const DEPARTMENT_ROLES: { id: Role; label: string }[] = [
  { id: 'nurse', label: 'Nurse' },
  { id: 'receptionist', label: 'Reception' },
  { id: 'lab_staff', label: 'Lab Staff' },
  { id: 'pharmacist', label: 'Pharmacist' },
  { id: 'billing_staff', label: 'Billing' },
  { id: 'emergency_staff', label: 'Emergency' },
];

const ROLE_META: Record<
  Role,
  { label: string; short: string; headline: string; summary: string; permissions: string[] }
> = {
  patient: {
    label: 'Patient / Donor',
    short: 'Patient',
    headline: 'Access verified medical appeals, records, and care bookings.',
    summary: 'Manage your Health Passport, book beds/labs/doctors, or support verified patient milestones.',
    permissions: [
      'Manage Health Passport, consent & medicine reminders',
      'Book ICU beds, lab tests, and doctor OPD tokens',
      'Submit appeals or contribute via Razorpay',
    ],
  },
  doctor: {
    label: 'Physician',
    short: 'Doctor',
    headline: 'Sign off on clinical diagnoses, orders, and treatment milestones.',
    summary: 'Review patient histories, validate ICD-10 coding, sign prescriptions, and authorize surgical releases.',
    permissions: [
      'Review consented patient records & AI clinical triage',
      'Run RAG + Biomedical NER clinical alignment audits',
      'Confirm surgical completion to record a release',
    ],
  },
  admin: {
    label: 'Hospital Admin',
    short: 'Admin',
    headline: 'Manage hospital billing nodes, beds, and 3-stage releases.',
    summary: 'Oversee institutional compliance, fraud ring detection, cost splits, and 3-stage release records.',
    permissions: [
      'Verify partner hospital nodes & scan fraud ring graphs',
      'Authorize 30% / 40% / 30% escrow tranches',
      'Review real-time audit & operational logs',
    ],
  },
  nurse: {
    label: 'Nursing Staff',
    short: 'Nurse',
    headline: 'Coordinate ward care, vitals, and medication administration.',
    summary: 'Monitor assigned ward patients, log vitals, administer scheduled doses, and escalate alerts.',
    permissions: [
      'Record ward vitals & Medication Administration (MAR)',
      'Manage shift handovers & patient care tasks',
      'Escalate clinical deterioration to physicians',
    ],
  },
  receptionist: {
    label: 'Front Desk / Reception',
    short: 'Reception',
    headline: 'Streamline patient registration, tokens, and admissions.',
    summary: 'Generate UHIDs, manage live OPD queues, check-in arrivals, and initiate ward admissions.',
    permissions: [
      'Register patients & detect duplicate records',
      'Manage OPD queue tokens & check-ins',
      'Coordinate admission & billing handoffs',
    ],
  },
  lab_staff: {
    label: 'Laboratory Staff',
    short: 'Lab Staff',
    headline: 'Track diagnostic samples and publish verified reports.',
    summary: 'Process doctor test orders, barcode samples, enter results, and flag critical values.',
    permissions: [
      'Manage sample collection & barcode tracking',
      'Verify & publish diagnostic lab reports',
      'Trigger critical result escalation alerts',
    ],
  },
  pharmacist: {
    label: 'Pharmacist',
    short: 'Pharmacist',
    headline: 'Verify prescriptions, dispense safely, and monitor expiry.',
    summary: 'Validate digital prescriptions, check allergies/interactions, and track batch inventory.',
    permissions: [
      'Verify & dispense digital prescriptions',
      'Monitor batch stock & near-expiry alerts',
      'Sync dispensed schedules to patient reminders',
    ],
  },
  billing_staff: {
    label: 'Billing & Insurance',
    short: 'Billing',
    headline: 'Manage itemized invoices, pre-auths, and insurance claims.',
    summary: 'Prepare transparent cost estimates, reconcile payments, and track insurance claim packets.',
    permissions: [
      'Generate itemized hospital invoices & receipts',
      'Prepare & track insurance pre-authorization claims',
      'Reconcile Razorpay & CSR pool settlements',
    ],
  },
  emergency_staff: {
    label: 'Emergency Coordinator',
    short: 'Emergency',
    headline: 'Coordinate ambulances, Bi-GRU alerts, and ICU readiness.',
    summary: 'Dispatch nearest ambulances, monitor transit vitals, and prepare receiving ER bays.',
    permissions: [
      'Dispatch ambulances & reserve ICU beds atomically',
      'Monitor Bi-GRU transit deterioration ER alerts',
      'Access audited break-glass emergency summaries',
    ],
  },
};

const VALID_ROLES: UserRole[] = [
  'patient',
  'doctor',
  'nurse',
  'receptionist',
  'admin',
  'lab_staff',
  'pharmacist',
  'billing_staff',
  'emergency_staff',
  'super_admin',
];

function getSafeRedirectPath(resolvedRole?: string): string {
  const defaultTab = getDefaultTabForRole(resolvedRole);
  if (typeof window === 'undefined') return `/dashboard?tab=${defaultTab}`;
  const param = new URLSearchParams(window.location.search).get('redirect') || '';
  if (param.startsWith('/') && !param.startsWith('//')) {
    return param;
  }
  return `/dashboard?tab=${defaultTab}`;
}

export default function LoginPage() {
  const [role, setRole] = useState<Role>('patient');
  const [mode, setMode] = useState<Mode>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [licenseId, setLicenseId] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [loading, setLoading] = useState(false);

  const activeMeta = ROLE_META[role];

  const persistUserProfile = async (authUser: User): Promise<UserRole> => {
    const userRef = doc(db, 'users', authUser.uid);
    let existingSnap = null;
    try {
      existingSnap = await getDoc(userRef);
    } catch {
      // If rules restrict pre-read, continue with selected role
    }

    const existingData = existingSnap?.exists() ? (existingSnap.data() as Partial<UserProfile>) : null;
    const tokenClaims = await authUser.getIdTokenResult().catch(() => null);
    const claimRole = typeof tokenClaims?.claims?.role === 'string' ? tokenClaims.claims.role : undefined;

    const resolvedRole: UserRole =
      claimRole && VALID_ROLES.includes(claimRole as UserRole)
        ? (claimRole as UserRole)
        : existingData?.role && VALID_ROLES.includes(existingData.role)
        ? existingData.role
        : role;

    const profile: UserProfile = {
      uid: authUser.uid,
      email: authUser.email || email,
      displayName:
        displayName.trim() ||
        authUser.displayName ||
        existingData?.displayName ||
        (authUser.email || email).split('@')[0] ||
        'MediTrust User',
      role: resolvedRole,
      licenseId: licenseId.trim() || existingData?.licenseId || '',
      verified: existingData ? Boolean(existingData.verified) : resolvedRole === 'patient',
      createdAt: existingData?.createdAt || new Date().toISOString(),
    };

    try {
      if (!existingSnap?.exists()) {
        await setDoc(userRef, profile);
      } else {
        // On repeat sign-in, only update mutable display fields so immutable rules never reject login
        await setDoc(
          userRef,
          {
            email: profile.email,
            displayName: profile.displayName,
            ...(profile.licenseId ? { licenseId: profile.licenseId } : {}),
          },
          { merge: true }
        );
      }
    } catch (syncErr) {
      console.warn('Non-fatal user profile sync warning:', syncErr);
    }

    return resolvedRole;
  };

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !password) {
      setErrorMsg('Please fill in all required fields.');
      return;
    }

    setLoading(true);
    setErrorMsg('');
    setSuccessMsg('');

    try {
      if (mode === 'signin') {
        const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
        const resolvedRole = await persistUserProfile(cred.user);
        const target = getSafeRedirectPath(resolvedRole);
        const roleLabel = ROLE_META[resolvedRole as Role]?.label || resolvedRole;
        setSuccessMsg(`Signed in as ${roleLabel}. Redirecting...`);
        setTimeout(() => {
          window.location.href = target;
        }, 600);
      } else {
        const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
        const resolvedRole = await persistUserProfile(cred.user);
        const target = getSafeRedirectPath(resolvedRole);
        setSuccessMsg(`Account registered for ${activeMeta.label}. Redirecting...`);
        setTimeout(() => {
          window.location.href = target;
        }, 700);
      }
    } catch (error: unknown) {
      console.error(error);
      const err = error as { code?: string; message?: string };
      let cleanMsg = err.message || 'Authentication failed. Please check your credentials.';
      if (err.code === 'auth/email-already-in-use') {
        cleanMsg = 'An account with this email address already exists. Please use Sign In.';
      } else if (err.code === 'auth/invalid-credential' || err.code === 'auth/wrong-password' || err.code === 'auth/user-not-found') {
        cleanMsg = 'Invalid email or password. Please verify your credentials.';
      } else if (err.code === 'auth/weak-password') {
        cleanMsg = 'Password must be at least 6 characters long.';
      } else if (err.code === 'auth/too-many-requests') {
        cleanMsg = 'Too many failed attempts. Please wait a moment and try again.';
      }
      setErrorMsg(cleanMsg);
      setLoading(false);
    }
  };

  const handleGoogleAuth = async () => {
    setLoading(true);
    setErrorMsg('');
    setSuccessMsg('');

    const provider = new GoogleAuthProvider();
    try {
      const cred = await signInWithPopup(auth, provider);
      const resolvedRole = await persistUserProfile(cred.user);
      const target = getSafeRedirectPath(resolvedRole);
      const roleLabel = ROLE_META[resolvedRole as Role]?.label || resolvedRole;
      setSuccessMsg(`Authenticated with Google as ${roleLabel}. Redirecting...`);
      setTimeout(() => {
        window.location.href = target;
      }, 600);
    } catch (error: unknown) {
      console.error(error);
      const err = error as { message?: string };
      setErrorMsg(err.message || 'Google sign-in was canceled.');
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-[#0F172A] grid grid-cols-1 lg:grid-cols-12 overflow-x-hidden">
      {/* Left Institutional Panel */}
      <aside className="lg:col-span-5 bg-[#0B1120] text-white p-6 sm:p-10 lg:p-12 flex flex-col justify-between border-b lg:border-b-0 lg:border-r border-slate-800">
        <div className="space-y-6 lg:space-y-10">
          <Link href="/" className="inline-flex items-center gap-2.5">
            <svg className="w-8 h-8 shrink-0" viewBox="0 0 32 32" fill="none" aria-hidden="true">
              <rect width="32" height="32" rx="8" fill="#0F766E" />
              <path d="M16 7.5V24.5M7.5 16H24.5" stroke="#FFFFFF" strokeWidth="2.5" strokeLinecap="round" />
              <circle cx="16" cy="16" r="3.5" fill="#0F766E" stroke="#A7F3D0" strokeWidth="1.5" />
            </svg>
            <div>
              <span className="text-base font-bold tracking-tight text-white leading-none block">
                MediTrust
              </span>
              <span className="text-[10px] font-mono uppercase tracking-widest text-teal-300 block mt-0.5">
                Clinical Portal
              </span>
            </div>
          </Link>

          <motion.div
            key={role}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.25 }}
            className="space-y-4 sm:space-y-5"
          >
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-teal-500/10 border border-teal-500/25 text-teal-300 text-[11px] font-mono uppercase tracking-wider">
              <Building2 className="w-3.5 h-3.5 shrink-0" />
              <span>{activeMeta.label} Access</span>
            </span>

            <h2 className="text-xl sm:text-3xl font-bold tracking-tight leading-snug text-white">
              {activeMeta.headline}
            </h2>

            <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
              {activeMeta.summary}
            </p>

            <div className="hidden sm:block space-y-3 pt-3 border-t border-slate-800">
              <span className="text-[10px] font-mono uppercase tracking-wider text-slate-400 block">
                Portal Capabilities
              </span>
              {activeMeta.permissions.map((perm) => (
                <div key={perm} className="flex items-start gap-2.5 text-xs text-slate-300">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                  <span>{perm}</span>
                </div>
              ))}
            </div>
          </motion.div>
        </div>

        <div className="pt-6 lg:pt-8 mt-6 lg:mt-8 border-t border-slate-800 flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-slate-400">
          <span className="inline-flex items-center gap-1.5">
            <Lock className="w-3.5 h-3.5 text-teal-400" />
            Secured by Firebase Auth
          </span>
          <span className="inline-flex items-center gap-1.5">
            <FileCheck2 className="w-3.5 h-3.5 text-emerald-400" />
            Sample Receipts
          </span>
        </div>
      </aside>

      {/* Right Auth Form Panel */}
      <main className="lg:col-span-7 flex flex-col justify-between p-4 sm:p-10 lg:p-12 bg-[#F8FAFC]">
        <div className="flex items-center justify-between max-w-md w-full mx-auto pt-2">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#475569] hover:text-[#0F172A] transition-colors py-1"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to home</span>
          </Link>
          <span className="text-[11px] font-mono text-[#64748B]">Donors can give as guests</span>
        </div>

        <div className="w-full max-w-md mx-auto my-6 sm:my-8">
          <div className="surface-card rounded-2xl p-6 sm:p-8 space-y-6">
            <div className="space-y-1.5">
              <div className="w-10 h-10 rounded-xl bg-[#F0FDFA] border border-[#99F6E4] flex items-center justify-center text-[#0F766E] mb-3">
                <ShieldCheck className="w-5 h-5" />
              </div>
              <h1 className="text-xl font-bold tracking-tight text-[#111827]">
                {mode === 'signin' ? 'Sign in to MediTrust' : 'Create a MediTrust account'}
              </h1>
              <p className="text-xs text-[#6B7280]">
                Select your role and authenticate to enter the clinical console.
              </p>
            </div>

            {/* Role Selector */}
            <div className="space-y-2">
              <div
                role="tablist"
                aria-label="Primary account role"
                className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-[#F1F5F9] border border-[#E2E8F0]"
              >
                {PRIMARY_ROLES.map((r) => {
                  const isSelected = role === r;
                  return (
                    <button
                      key={r}
                      type="button"
                      role="tab"
                      aria-selected={isSelected}
                      disabled={loading}
                      onClick={() => {
                        setRole(r);
                        setErrorMsg('');
                        setSuccessMsg('');
                      }}
                      className={`relative min-h-[40px] py-2 px-2 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                        isSelected
                          ? 'text-[#0F172A]'
                          : 'text-[#64748B] hover:text-[#0F172A] disabled:opacity-50'
                      }`}
                    >
                      {isSelected && (
                        <motion.span
                          layoutId="loginRolePill"
                          transition={{ type: 'spring', stiffness: 400, damping: 32 }}
                          className="absolute inset-0 bg-white rounded-lg shadow-xs border border-[#E2E8F0]/80"
                        />
                      )}
                      <span className="relative z-10">{ROLE_META[r].short}</span>
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[10px] font-mono uppercase text-[#64748B] mr-1">Hospital Dept:</span>
                {DEPARTMENT_ROLES.map((dept) => {
                  const active = role === dept.id;
                  return (
                    <button
                      key={dept.id}
                      type="button"
                      disabled={loading}
                      onClick={() => {
                        setRole(dept.id);
                        setErrorMsg('');
                        setSuccessMsg('');
                      }}
                      className={`px-2 py-1 rounded-md text-[11px] font-semibold border transition-colors cursor-pointer ${
                        active
                          ? 'bg-[#0F766E] text-white border-[#0F766E]'
                          : 'bg-white text-[#475569] border-[#E2E8F0] hover:bg-[#F8FAFC]'
                      }`}
                    >
                      {dept.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <form onSubmit={handleAuthSubmit} className="space-y-4" noValidate>
              {successMsg && (
                <div
                  role="status"
                  aria-live="polite"
                  className="p-3 rounded-xl bg-[#ECFDF5] border border-[#A7F3D0] text-[#065F46] text-xs font-medium flex items-center gap-2"
                >
                  <CheckCircle2 className="w-4 h-4 shrink-0 text-[#059669]" />
                  <span>{successMsg}</span>
                </div>
              )}

              {errorMsg && (
                <div
                  role="alert"
                  className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-medium flex items-center gap-2"
                >
                  <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
                  <span>{errorMsg}</span>
                </div>
              )}

              {mode === 'signup' && (
                <div>
                  <label htmlFor="name-login" className="block text-xs font-medium text-[#374151] mb-1.5">
                    Full Name
                  </label>
                  <input
                    id="name-login"
                    type="text"
                    disabled={loading}
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="Dr. Ananya Rao / Aarav Sharma"
                    className="w-full bg-white border border-[#E5E7EB] rounded-xl px-3.5 py-2.5 text-sm text-[#111827] placeholder-[#9CA3AF] focus:outline-none focus:ring-2 focus:ring-[#0F766E]/20 focus:border-[#0F766E] transition-all"
                  />
                </div>
              )}

              {(role === 'doctor' || role === 'admin') && (
                <div>
                  <label htmlFor="license-login" className="block text-xs font-medium text-[#374151] mb-1.5">
                    {role === 'doctor' ? 'Medical Registration / NMC ID' : 'Hospital Node / Admin License ID'}
                  </label>
                  <input
                    id="license-login"
                    type="text"
                    disabled={loading}
                    value={licenseId}
                    onChange={(e) => setLicenseId(e.target.value)}
                    placeholder={role === 'doctor' ? 'e.g. NMC-MH-2024-8841' : 'e.g. HOSP-NODE-MUM-01'}
                    className="w-full bg-white border border-[#E5E7EB] rounded-xl px-3.5 py-2.5 text-sm font-mono text-[#111827] placeholder-[#9CA3AF] focus:outline-none focus:ring-2 focus:ring-[#0F766E]/20 focus:border-[#0F766E] transition-all"
                  />
                </div>
              )}

              <div>
                <label htmlFor="email-login" className="block text-xs font-medium text-[#374151] mb-1.5">
                  Email address
                </label>
                <input
                  id="email-login"
                  type="email"
                  autoComplete="email"
                  required
                  disabled={loading}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@hospital.org"
                  className="w-full min-h-[44px] bg-white border border-[#E5E7EB] rounded-xl px-3.5 py-2.5 text-sm text-[#111827] placeholder-[#9CA3AF] focus:outline-none focus:ring-2 focus:ring-[#0F766E]/20 focus:border-[#0F766E] transition-all"
                />
              </div>

              <div>
                <label htmlFor="password-login" className="block text-xs font-medium text-[#374151] mb-1.5">
                  Password
                </label>
                <div className="relative">
                  <input
                    id="password-login"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
                    required
                    disabled={loading}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter your password"
                    className="w-full min-h-[44px] bg-white border border-[#E5E7EB] rounded-xl pl-3.5 pr-11 py-2.5 text-sm text-[#111827] placeholder-[#9CA3AF] focus:outline-none focus:ring-2 focus:ring-[#0F766E]/20 focus:border-[#0F766E] transition-all"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-1.5 top-1/2 -translate-y-1/2 w-9 h-9 flex items-center justify-center rounded-lg text-[#6B7280] hover:text-[#111827] cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full min-h-[46px] py-2.5 px-4 rounded-xl bg-[#0F766E] hover:bg-[#0D625B] disabled:opacity-50 text-white text-sm font-semibold transition-colors cursor-pointer flex items-center justify-center gap-2 shadow-xs"
              >
                {loading && (
                  <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                )}
                <span>
                  {mode === 'signin' ? `Sign in as ${activeMeta.label}` : `Create ${activeMeta.label} account`}
                </span>
              </button>
            </form>

            <div className="relative flex items-center justify-center">
              <div className="border-t border-[#E5E7EB] w-full" />
              <span className="bg-white px-3 text-[11px] font-medium text-[#6B7280] whitespace-nowrap">
                Or continue with
              </span>
              <div className="border-t border-[#E5E7EB] w-full" />
            </div>

            <button
              type="button"
              onClick={handleGoogleAuth}
              disabled={loading}
              className="w-full min-h-[46px] py-2.5 px-4 rounded-xl bg-white border border-[#E5E7EB] hover:bg-[#F3F1EC] text-[#111827] text-sm font-medium transition-colors flex items-center justify-center gap-2.5 cursor-pointer disabled:opacity-50"
            >
              <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="#4285F4"
                  d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                />
                <path
                  fill="#34A853"
                  d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                />
                <path
                  fill="#EA4335"
                  d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                />
              </svg>
              <span>Continue with Google</span>
            </button>

            <div className="text-center pt-1">
              <button
                type="button"
                disabled={loading}
                onClick={() => {
                  setMode((prev) => (prev === 'signin' ? 'signup' : 'signin'));
                  setErrorMsg('');
                  setSuccessMsg('');
                }}
                className="min-h-[40px] px-3 text-xs font-semibold text-[#0F766E] hover:text-[#0D625B] cursor-pointer disabled:opacity-50"
              >
                {mode === 'signin'
                  ? 'Need an account? Register here'
                  : 'Already registered? Sign in'}
              </button>
            </div>
          </div>
        </div>

        <footer className="text-center text-xs text-[#6B7280] max-w-md w-full mx-auto pb-2">
          &copy; {new Date().getFullYear()} MediTrust Clinical Portal
        </footer>
      </main>
    </div>
  );
}
