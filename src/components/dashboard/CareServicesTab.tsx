"use client";

import React, { useState, useEffect, useCallback } from "react";
import { motion } from "framer-motion";
import {
  BedDouble,
  Building2,
  FlaskConical,
  Stethoscope,
  MapPin,
  Navigation,
  Star,
  CalendarCheck,
  Search,
  CheckCircle2,
  Loader2,
  Clock,
  Video,
  Sparkles,
  BellRing,
} from "lucide-react";
import { collection, onSnapshot } from "firebase/firestore";
import { auth, db } from "@/lib/firebase";
import { authFetch } from "@/lib/authFetch";
import {
  HOSPITAL_BED_DIRECTORY,
  DIAGNOSTIC_LABS,
  DOCTORS_DIRECTORY,
  DOCTOR_SPECIALTIES,
  type DoctorSpecialty,
  haversineKm,
} from "@/lib/careDirectory";
import { ShowToastFn } from "./types";

interface CareBooking {
  id: string;
  type: "bed" | "lab" | "doctor";
  providerId: string;
  providerName: string;
  subtitle: string;
  amountInr: number;
  status: string;
  rated?: boolean;
  userRating?: number;
  consultMode?: "in_person" | "video";
  esiLevel?: number;
  priority?: string;
  tokenNumber?: number;
  queueToken?: string;
  currentServingToken?: number;
  estWaitMinutes?: number;
  aiIntakeBrief?: string;
  createdAt: string;
}

interface DoctorQueueInfo {
  currentServingToken: number;
  lastIssuedToken: number;
  ewmaConsultMinutes: number;
  patientsAhead: number;
  estWaitMinutes: number;
}

interface CareServicesTabProps {
  showToast: ShowToastFn;
}

export default function CareServicesTab({ showToast }: CareServicesTabProps) {
  const [subTab, setSubTab] = useState<"beds" | "labs" | "doctors" | "bookings">("beds");
  const [userLat, setUserLat] = useState<number | null>(null);
  const [userLng, setUserLng] = useState<number | null>(null);
  const [isLocating, setIsLocating] = useState(false);

  const [bookings, setBookings] = useState<CareBooking[]>([]);
  const [ratingStats, setRatingStats] = useState<Record<string, { sum: number; count: number }>>({});
  const [bedOverrides, setBedOverrides] = useState<
    Record<string, { icuBedsAvailable: number; normalBedsAvailable: number }>
  >({});
  const [doctorQueues, setDoctorQueues] = useState<Record<string, DoctorQueueInfo>>({});
  const [isLiveSynced, setIsLiveSynced] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  // Filters & selections
  const [bedSearch, setBedSearch] = useState("");
  const [labSearch, setLabSearch] = useState("");
  const [selectedTestByLab, setSelectedTestByLab] = useState<Record<string, string>>({});
  const [homeCollectByLab, setHomeCollectByLab] = useState<Record<string, boolean>>({});
  const [specialtyFilter, setSpecialtyFilter] = useState<"All" | DoctorSpecialty>("All");
  const [doctorSort, setDoctorSort] = useState<"rating" | "nearest">("rating");
  const [selectedSlotByDoc, setSelectedSlotByDoc] = useState<Record<string, string>>({});
  const [consultModeByDoc, setConsultModeByDoc] = useState<Record<string, "in_person" | "video">>({});
  const [preConsultSymptoms, setPreConsultSymptoms] = useState("");
  const [preConsultEsi, setPreConsultEsi] = useState<number>(3);

  // Rating state for doctor bookings
  const [ratingDraft, setRatingDraft] = useState<Record<string, { stars: number; review: string }>>({});

  const loadCareData = useCallback(async () => {
    try {
      const token = await auth.currentUser?.getIdToken();
      if (!token) return;
      const res = await fetch("/api/care/book", {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) return;
      const data = await res.json();
      setBookings(Array.isArray(data.bookings) ? data.bookings : []);
      setRatingStats(data.ratingStats || {});
      setBedOverrides(data.bedOverrides || {});
      setDoctorQueues(data.doctorQueues || {});
    } catch {
      // Ignore silent load errors
    }
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const token = await auth.currentUser?.getIdToken();
        if (!token || !active) return;
        const res = await fetch("/api/care/book", {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!res.ok || !active) return;
        const data = await res.json();
        if (!active) return;
        setBookings(Array.isArray(data.bookings) ? data.bookings : []);
        setRatingStats(data.ratingStats || {});
        setBedOverrides(data.bedOverrides || {});
        setDoctorQueues(data.doctorQueues || {});
      } catch {
        // Ignore silent load errors
      }
    })();

    const unsubBeds = onSnapshot(
      collection(db, "hospital_bed_inventory"),
      (snap) => {
        if (!active) return;
        const nextBeds: Record<string, { icuBedsAvailable: number; normalBedsAvailable: number }> = {};
        snap.docs.forEach((d) => {
          const data = d.data() as { icuBedsAvailable?: number; normalBedsAvailable?: number };
          nextBeds[d.id] = {
            icuBedsAvailable: Number(data.icuBedsAvailable ?? 0),
            normalBedsAvailable: Number(data.normalBedsAvailable ?? 0),
          };
        });
        setBedOverrides(nextBeds);
        setIsLiveSynced(true);
      },
      () => {
        // Graceful fallback to API snapshot if rules aren't deployed yet
      }
    );

    const unsubQueues = onSnapshot(
      collection(db, "doctor_queues"),
      (snap) => {
        if (!active) return;
        const nextQueues: Record<string, DoctorQueueInfo> = {};
        snap.docs.forEach((d) => {
          const q = d.data() as {
            currentServingToken?: number;
            lastIssuedToken?: number;
            ewmaConsultMinutes?: number;
          };
          const serving = Number(q.currentServingToken ?? 1);
          const issued = Number(q.lastIssuedToken ?? 1);
          const ewma = Number(q.ewmaConsultMinutes ?? 10);
          const ahead = Math.max(0, issued - serving);
          nextQueues[d.id] = {
            currentServingToken: serving,
            lastIssuedToken: issued,
            ewmaConsultMinutes: ewma,
            patientsAhead: ahead,
            estWaitMinutes: Math.max(5, Math.round(ahead * ewma)),
          };
        });
        setDoctorQueues(nextQueues);
        setIsLiveSynced(true);
      },
      () => {
        // Graceful fallback to API snapshot if rules aren't deployed yet
      }
    );

    return () => {
      active = false;
      unsubBeds();
      unsubQueues();
    };
  }, []);

  const detectLocation = () => {
    if (!navigator.geolocation) {
      setUserLat(19.076);
      setUserLng(72.8777);
      showToast("Geolocation unavailable. Using Central Mumbai coordinates.", "info");
      return;
    }
    setIsLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setUserLat(pos.coords.latitude);
        setUserLng(pos.coords.longitude);
        setDoctorSort("nearest");
        setIsLocating(false);
        showToast("GPS location enabled — sorted by nearest hospitals, labs & doctors.", "success");
      },
      () => {
        setUserLat(19.076);
        setUserLng(72.8777);
        setIsLocating(false);
        showToast("Location permission denied. Using Central Mumbai coordinates.", "info");
      },
      { enableHighAccuracy: true, timeout: 5000 }
    );
  };

  const bookBed = async (hospitalId: string, bedType: "icu" | "normal") => {
    setBusyId(`${hospitalId}-${bedType}`);
    try {
      const res = await authFetch("/api/care/book", {
        action: "book_bed",
        hospitalId,
        bedType,
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || "Could not book bed.", "error");
        return;
      }
      if (data.nextCounts) {
        setBedOverrides((prev) => ({ ...prev, [hospitalId]: data.nextCounts }));
      }
      if (data.booking) {
        setBookings((prev) => [data.booking, ...prev]);
      }
      showToast(`${bedType.toUpperCase()} bed confirmed! View in My Bookings.`, "success");
    } finally {
      setBusyId(null);
    }
  };

  const bookLabTest = async (labId: string, fallbackTestId: string) => {
    const testId = selectedTestByLab[labId] || fallbackTestId;
    setBusyId(`${labId}-lab`);
    try {
      const res = await authFetch("/api/care/book", {
        action: "book_lab",
        labId,
        testId,
        homeCollection: Boolean(homeCollectByLab[labId]),
        dateSlot: "Tomorrow · 09:00 AM",
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || "Could not schedule lab test.", "error");
        return;
      }
      if (data.booking) setBookings((prev) => [data.booking, ...prev]);
      showToast("Lab appointment scheduled! View in My Bookings.", "success");
    } finally {
      setBusyId(null);
    }
  };

  const bookDoctor = async (doctorId: string, defaultSlot: string) => {
    const slot = selectedSlotByDoc[doctorId] || defaultSlot;
    const consultMode = consultModeByDoc[doctorId] || "in_person";
    setBusyId(`${doctorId}-doc`);
    try {
      const res = await authFetch("/api/care/book", {
        action: "book_doctor",
        doctorId,
        slot,
        consultMode,
        esiLevel: preConsultEsi,
        symptoms: preConsultSymptoms,
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || "Could not book doctor appointment.", "error");
        return;
      }
      if (data.queue) {
        setDoctorQueues((prev) => ({ ...prev, [doctorId]: data.queue }));
      }
      if (data.booking) setBookings((prev) => [data.booking, ...prev]);
      showToast(
        `Token ${data.booking?.queueToken || ""} booked! Est. wait ~${data.booking?.estWaitMinutes ?? 10} mins.`,
        "success"
      );
    } finally {
      setBusyId(null);
    }
  };

  const advanceDoctorQueue = async (booking: CareBooking) => {
    setBusyId(`adv-${booking.id}`);
    try {
      const res = await authFetch("/api/care/book", {
        action: "advance_queue",
        doctorId: booking.providerId,
        bookingId: booking.id,
      });
      const data = await res.json();
      if (!res.ok) return;
      if (data.queue) {
        setDoctorQueues((prev) => ({ ...prev, [booking.providerId]: data.queue }));
      }
      await loadCareData();
      if (data.turnAlertSent) {
        showToast(`"Your Turn Is Next" alert triggered for ${booking.queueToken}!`, "success");
      } else {
        showToast(`Queue advanced to T-${data.queue?.currentServingToken}.`, "info");
      }
    } finally {
      setBusyId(null);
    }
  };

  const submitDoctorRating = async (booking: CareBooking) => {
    const draft = ratingDraft[booking.id] || { stars: 5, review: "" };
    setBusyId(`rate-${booking.id}`);
    try {
      const res = await authFetch("/api/care/book", {
        action: "rate_doctor",
        doctorId: booking.providerId,
        bookingId: booking.id,
        rating: draft.stars,
        review: draft.review,
      });
      if (!res.ok) {
        showToast("Could not submit rating.", "error");
        return;
      }
      showToast("Thank you for rating! Nearby doctor rankings updated.", "success");
      await loadCareData();
    } finally {
      setBusyId(null);
    }
  };

  const hospitalsSorted = HOSPITAL_BED_DIRECTORY.map((h) => {
    const ov = bedOverrides[h.id];
    const dist = userLat !== null && userLng !== null ? haversineKm(userLat, userLng, h.lat, h.lng) : null;
    return {
      ...h,
      icuBedsAvailable: ov?.icuBedsAvailable ?? h.icuBedsAvailable,
      normalBedsAvailable: ov?.normalBedsAvailable ?? h.normalBedsAvailable,
      distanceKm: dist,
    };
  })
    .filter(
      (h) =>
        h.name.toLowerCase().includes(bedSearch.toLowerCase()) ||
        h.address.toLowerCase().includes(bedSearch.toLowerCase())
    )
    .sort((a, b) => (a.distanceKm !== null && b.distanceKm !== null ? a.distanceKm - b.distanceKm : b.rating - a.rating));

  const labsSorted = DIAGNOSTIC_LABS.map((l) => ({
    ...l,
    distanceKm: userLat !== null && userLng !== null ? haversineKm(userLat, userLng, l.lat, l.lng) : null,
  }))
    .filter(
      (l) =>
        l.name.toLowerCase().includes(labSearch.toLowerCase()) ||
        l.tests.some((t) => t.name.toLowerCase().includes(labSearch.toLowerCase()))
    )
    .sort((a, b) => (a.distanceKm !== null && b.distanceKm !== null ? a.distanceKm - b.distanceKm : b.rating - a.rating));

  const doctorsSorted = DOCTORS_DIRECTORY.map((d) => {
    const extra = ratingStats[d.id];
    const totalCount = d.reviewCount + (extra?.count || 0);
    const avgRating = extra
      ? Number(((d.rating * d.reviewCount + extra.sum) / totalCount).toFixed(2))
      : d.rating;
    const dist = userLat !== null && userLng !== null ? haversineKm(userLat, userLng, d.lat, d.lng) : null;
    return { ...d, rating: avgRating, reviewCount: totalCount, distanceKm: dist };
  })
    .filter((d) => specialtyFilter === "All" || d.specialty === specialtyFilter)
    .sort((a, b) => {
      if (doctorSort === "nearest" && a.distanceKm !== null && b.distanceKm !== null) {
        return a.distanceKm - b.distanceKm;
      }
      return b.rating - a.rating;
    });

  return (
    <motion.section
      key="care"
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -8 }}
      transition={{ duration: 0.2 }}
      className="space-y-6"
    >
      {/* Top GPS & Sub-Navigation Bar */}
      <div className="surface-card p-5 rounded-2xl flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-wrap gap-2">
          {[
            { id: "beds", label: "Hospital Beds (ICU & Normal)", icon: BedDouble },
            { id: "labs", label: "Lab Tests & Rates", icon: FlaskConical },
            { id: "doctors", label: "Find Doctors & Ratings", icon: Stethoscope },
            { id: "bookings", label: `My Bookings (${bookings.length})`, icon: CalendarCheck },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = subTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSubTab(tab.id as typeof subTab)}
                className={`px-3.5 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-2 transition-all cursor-pointer ${
                  active
                    ? "bg-[#0F766E] text-white shadow-sm shadow-[#0F766E]/20"
                    : "bg-[#F8FAFC] text-[#475569] border border-[#E2E8F0] hover:bg-[#F1F5F9]"
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2">
          <span
            className={`px-2.5 py-1.5 rounded-xl text-[10px] font-mono font-bold uppercase inline-flex items-center gap-1.5 border ${
              isLiveSynced
                ? "bg-emerald-50 border-emerald-200 text-emerald-700"
                : "bg-slate-50 border-slate-200 text-slate-600"
            }`}
          >
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                isLiveSynced ? "bg-emerald-500 animate-pulse" : "bg-slate-400"
              }`}
            />
            {isLiveSynced ? "Live Sync" : "Snapshot"}
          </span>

        <button
          type="button"
          onClick={detectLocation}
          disabled={isLocating}
          className="px-4 py-2 rounded-xl bg-[#F0FDFA] hover:bg-[#CCFBF1] border border-[#99F6E4] text-[#0F766E] text-xs font-semibold inline-flex items-center gap-2 cursor-pointer shrink-0"
        >
          {isLocating ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Navigation className="w-3.5 h-3.5" />}
          <span>
            {userLat !== null && userLng !== null
              ? `Nearby Active (${userLat.toFixed(2)}°N, ${userLng.toFixed(2)}°E)`
              : "Turn On Location (Find Nearby)"}
          </span>
        </button>
        </div>
      </div>

      {/* 1. HOSPITAL BED BOOKING */}
      {subTab === "beds" && (
        <div className="space-y-4">
          <div className="relative max-w-md">
            <Search className="w-4 h-4 text-[#64748B] absolute left-3.5 top-3" />
            <input
              type="text"
              placeholder="Search hospitals by name or area..."
              value={bedSearch}
              onChange={(e) => setBedSearch(e.target.value)}
              className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-[#E2E8F0] bg-white text-xs focus:outline-none focus:ring-2 focus:ring-[#0F766E]"
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {hospitalsSorted.map((h) => (
              <div key={h.id} className="surface-card surface-card-hover p-5 rounded-2xl space-y-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <Building2 className="w-4 h-4 text-[#0F766E]" />
                      <h3 className="text-sm font-bold text-[#0F172A]">{h.name}</h3>
                    </div>
                    <p className="text-xs text-[#64748B] mt-1 flex items-center gap-1">
                      <MapPin className="w-3.5 h-3.5 shrink-0" />
                      <span>{h.address}</span>
                    </p>
                  </div>
                  <div className="text-right shrink-0 space-y-1">
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-[11px] font-semibold text-amber-800">
                      <Star className="w-3 h-3 fill-amber-500 text-amber-500" />
                      {h.rating}
                    </span>
                    {h.distanceKm !== null && (
                      <span className="block text-[11px] font-mono text-[#0F766E] font-semibold">
                        {h.distanceKm.toFixed(1)} km away
                      </span>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="p-3.5 rounded-xl bg-rose-50/60 border border-rose-200 space-y-2">
                    <div className="flex justify-between items-center text-xs">
                      <span className="font-semibold text-rose-900">ICU Beds</span>
                      <span className="font-mono font-bold text-rose-700">{h.icuBedsAvailable} free</span>
                    </div>
                    <p className="text-[11px] font-mono text-[#475569]">₹{h.icuRatePerDay.toLocaleString()}/day</p>
                    <button
                      type="button"
                      disabled={h.icuBedsAvailable <= 0 || busyId === `${h.id}-icu`}
                      onClick={() => bookBed(h.id, "icu")}
                      className="w-full py-2 rounded-lg bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-xs font-semibold cursor-pointer"
                    >
                      {busyId === `${h.id}-icu` ? "Booking..." : "Book ICU Bed"}
                    </button>
                  </div>

                  <div className="p-3.5 rounded-xl bg-[#F0FDFA] border border-[#CCFBF1] space-y-2">
                    <div className="flex justify-between items-center text-xs">
                      <span className="font-semibold text-[#0F766E]">Normal Beds</span>
                      <span className="font-mono font-bold text-[#059669]">{h.normalBedsAvailable} free</span>
                    </div>
                    <p className="text-[11px] font-mono text-[#475569]">₹{h.normalRatePerDay.toLocaleString()}/day</p>
                    <button
                      type="button"
                      disabled={h.normalBedsAvailable <= 0 || busyId === `${h.id}-normal`}
                      onClick={() => bookBed(h.id, "normal")}
                      className="w-full py-2 rounded-lg bg-[#0F766E] hover:bg-[#115E59] disabled:opacity-50 text-white text-xs font-semibold cursor-pointer"
                    >
                      {busyId === `${h.id}-normal` ? "Booking..." : "Book Normal Bed"}
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 2. LAB TESTING & TEST RATES */}
      {subTab === "labs" && (
        <div className="space-y-4">
          <div className="relative max-w-md">
            <Search className="w-4 h-4 text-[#64748B] absolute left-3.5 top-3" />
            <input
              type="text"
              placeholder="Search labs or test names (CBC, MRI, Thyroid, ECG)..."
              value={labSearch}
              onChange={(e) => setLabSearch(e.target.value)}
              className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-[#E2E8F0] bg-white text-xs focus:outline-none focus:ring-2 focus:ring-[#0F766E]"
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {labsSorted.map((lab) => {
              const activeTestId = selectedTestByLab[lab.id] || lab.tests[0].id;
              const activeTest = lab.tests.find((t) => t.id === activeTestId) || lab.tests[0];
              return (
                <div key={lab.id} className="surface-card surface-card-hover p-5 rounded-2xl space-y-4">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h3 className="text-sm font-bold text-[#0F172A]">{lab.name}</h3>
                      <p className="text-xs text-[#64748B] mt-1">{lab.address}</p>
                    </div>
                    <div className="text-right shrink-0 space-y-1">
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-[11px] font-semibold text-amber-800">
                        <Star className="w-3 h-3 fill-amber-500 text-amber-500" />
                        {lab.rating}
                      </span>
                      {lab.distanceKm !== null && (
                        <span className="block text-[11px] font-mono text-[#0F766E] font-semibold">
                          {lab.distanceKm.toFixed(1)} km away
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="space-y-2">
                    <label className="text-[11px] font-semibold text-[#475569] block">
                      Select Diagnostic Test &amp; Rate
                    </label>
                    <select
                      value={activeTestId}
                      onChange={(e) => setSelectedTestByLab((prev) => ({ ...prev, [lab.id]: e.target.value }))}
                      className="w-full px-3 py-2 rounded-xl border border-[#E2E8F0] bg-white text-xs focus:outline-none focus:ring-2 focus:ring-[#0F766E]"
                    >
                      {lab.tests.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.name} — ₹{t.priceInr.toLocaleString()} ({t.turnaround})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="flex items-center justify-between text-xs bg-[#F8FAFC] p-3 rounded-xl border border-[#E2E8F0]">
                    <label className="inline-flex items-center gap-2 cursor-pointer text-[#334155]">
                      <input
                        type="checkbox"
                        checked={Boolean(homeCollectByLab[lab.id])}
                        onChange={(e) => setHomeCollectByLab((prev) => ({ ...prev, [lab.id]: e.target.checked }))}
                        className="accent-[#0F766E]"
                      />
                      <span>Home Sample Collection</span>
                    </label>
                    <span className="font-mono font-bold text-[#0F766E]">
                      ₹{activeTest.priceInr.toLocaleString()}
                    </span>
                  </div>

                  <button
                    type="button"
                    disabled={busyId === `${lab.id}-lab`}
                    onClick={() => bookLabTest(lab.id, lab.tests[0].id)}
                    className="w-full py-2.5 rounded-xl bg-[#0F766E] hover:bg-[#115E59] disabled:opacity-50 text-white text-xs font-semibold cursor-pointer"
                  >
                    {busyId === `${lab.id}-lab` ? "Scheduling..." : `Book ${activeTest.name}`}
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* 3. SPECIALIST DOCTORS & RATINGS */}
      {subTab === "doctors" && (
        <div className="space-y-4">
          {/* AI Pre-Consult Intake & ESI Fast-Track Bar */}
          <div className="surface-card p-4 rounded-2xl grid grid-cols-1 lg:grid-cols-12 gap-3 items-center">
            <div className="lg:col-span-7">
              <label className="text-[11px] font-semibold text-[#0F766E] flex items-center gap-1.5 mb-1">
                <Sparkles className="w-3.5 h-3.5" />
                <span>AI Pre-Consultation Symptoms (Sent to doctor before visit to cut wait time)</span>
              </label>
              <input
                type="text"
                placeholder="e.g. Fever 101°F for 2 days, mild chest tightness, BP 130/85..."
                value={preConsultSymptoms}
                onChange={(e) => setPreConsultSymptoms(e.target.value)}
                className="w-full px-3.5 py-2 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] text-xs focus:outline-none focus:ring-2 focus:ring-[#0F766E]"
              />
            </div>
            <div className="lg:col-span-5">
              <label className="text-[11px] font-semibold text-[#475569] block mb-1">
                Urgency Priority (ESI 1-2 Fast-Tracks Queue)
              </label>
              <select
                value={preConsultEsi}
                onChange={(e) => setPreConsultEsi(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-xl border border-[#E2E8F0] bg-white text-xs focus:outline-none focus:ring-2 focus:ring-[#0F766E]"
              >
                <option value={1}>ESI 1 — Critical Emergency (Immediate Fast-Track)</option>
                <option value={2}>ESI 2 — High Acuity (Priority Fast-Track)</option>
                <option value={3}>ESI 3 — Moderate (Standard OPD Queue)</option>
                <option value={4}>ESI 4 — Routine / Follow-up (Video Consult Eligible)</option>
                <option value={5}>ESI 5 — Prescription Renewal</option>
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-1.5">
              {(["All", ...DOCTOR_SPECIALTIES] as const).map((spec) => (
                <button
                  key={spec}
                  type="button"
                  onClick={() => setSpecialtyFilter(spec)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                    specialtyFilter === spec
                      ? "bg-[#0F172A] text-white"
                      : "bg-white border border-[#E2E8F0] text-[#475569] hover:bg-[#F8FAFC]"
                  }`}
                >
                  {spec}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2 text-xs">
              <span className="text-[#64748B]">Sort:</span>
              <button
                type="button"
                onClick={() => setDoctorSort("rating")}
                className={`px-2.5 py-1 rounded-lg font-semibold cursor-pointer ${
                  doctorSort === "rating" ? "bg-[#F0FDFA] text-[#0F766E] border border-[#99F6E4]" : "text-[#475569]"
                }`}
              >
                Top Rated
              </button>
              <button
                type="button"
                onClick={() => setDoctorSort("nearest")}
                className={`px-2.5 py-1 rounded-lg font-semibold cursor-pointer ${
                  doctorSort === "nearest" ? "bg-[#F0FDFA] text-[#0F766E] border border-[#99F6E4]" : "text-[#475569]"
                }`}
              >
                Nearest
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {doctorsSorted.map((doc) => {
              const slot = selectedSlotByDoc[doc.id] || doc.availableSlots[0];
              const mode = consultModeByDoc[doc.id] || "in_person";
              const q = doctorQueues[doc.id] || {
                currentServingToken: 1,
                lastIssuedToken: 3,
                ewmaConsultMinutes: 10,
                patientsAhead: 2,
                estWaitMinutes: 20,
              };
              const fee = mode === "video" ? Math.round(doc.consultationFeeInr * 0.8) : doc.consultationFeeInr;
              return (
                <div key={doc.id} className="surface-card surface-card-hover p-5 rounded-2xl flex flex-col justify-between space-y-4">
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="px-2.5 py-0.5 rounded-full bg-[#F0FDFA] border border-[#CCFBF1] text-[11px] font-semibold text-[#0F766E]">
                        {doc.specialty}
                      </span>
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-700">
                        <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
                        {doc.rating} <span className="text-[#64748B] font-normal">({doc.reviewCount})</span>
                      </span>
                    </div>

                    <div>
                      <h3 className="text-sm font-bold text-[#0F172A]">{doc.name}</h3>
                      <p className="text-[11px] text-[#64748B]">
                        {doc.qualification} &middot; {doc.experienceYears} yrs exp
                      </p>
                    </div>

                    <div className="flex items-center justify-between bg-[#F8FAFC] border border-[#E2E8F0] px-3 py-2 rounded-xl text-[11px]">
                      <span className="font-mono text-[#334155]">
                        Serving <strong>T-{q.currentServingToken}</strong> ({q.patientsAhead} ahead)
                      </span>
                      <span className="font-mono font-semibold text-[#0F766E] inline-flex items-center gap-1">
                        <Clock className="w-3 h-3" />
                        ~{preConsultEsi <= 2 ? Math.max(5, Math.round(q.ewmaConsultMinutes * 0.5)) : q.estWaitMinutes}m wait
                      </span>
                    </div>

                    <div className="text-xs text-[#475569] space-y-0.5 pt-1">
                      <p className="font-medium text-[#0F172A]">{doc.hospitalName}</p>
                      <p className="text-[11px] text-[#64748B]">{doc.address}</p>
                      {doc.distanceKm !== null && (
                        <p className="text-[11px] font-mono text-[#0F766E] font-semibold">
                          {doc.distanceKm.toFixed(1)} km from you
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="space-y-3 pt-2 border-t border-[#E2E8F0]">
                    <div className="grid grid-cols-2 gap-1.5 bg-[#F1F5F9] p-1 rounded-xl text-[11px] font-semibold">
                      <button
                        type="button"
                        onClick={() => setConsultModeByDoc((prev) => ({ ...prev, [doc.id]: "in_person" }))}
                        className={`py-1.5 rounded-lg cursor-pointer ${
                          mode === "in_person" ? "bg-white text-[#0F172A] shadow-2xs" : "text-[#64748B]"
                        }`}
                      >
                        Clinic Visit
                      </button>
                      <button
                        type="button"
                        onClick={() => setConsultModeByDoc((prev) => ({ ...prev, [doc.id]: "video" }))}
                        className={`py-1.5 rounded-lg cursor-pointer inline-flex items-center justify-center gap-1 ${
                          mode === "video" ? "bg-white text-[#0F766E] shadow-2xs" : "text-[#64748B]"
                        }`}
                      >
                        <Video className="w-3 h-3" />
                        <span>Video (20% off)</span>
                      </button>
                    </div>

                    <div className="flex items-center justify-between text-xs">
                      <span className="text-[#64748B]">Consultation Fee</span>
                      <span className="font-mono font-bold text-[#0F172A]">₹{fee.toLocaleString()}</span>
                    </div>

                    <div className="flex flex-wrap gap-1.5">
                      {doc.availableSlots.map((s) => (
                        <button
                          key={s}
                          type="button"
                          onClick={() => setSelectedSlotByDoc((prev) => ({ ...prev, [doc.id]: s }))}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-mono cursor-pointer border ${
                            slot === s
                              ? "bg-[#0F766E] border-[#0F766E] text-white"
                              : "bg-[#F8FAFC] border-[#E2E8F0] text-[#334155]"
                          }`}
                        >
                          {s}
                        </button>
                      ))}
                    </div>

                    <button
                      type="button"
                      disabled={busyId === `${doc.id}-doc`}
                      onClick={() => bookDoctor(doc.id, doc.availableSlots[0])}
                      className="w-full py-2.5 rounded-xl bg-[#0F766E] hover:bg-[#115E59] disabled:opacity-50 text-white text-xs font-semibold cursor-pointer"
                    >
                      {busyId === `${doc.id}-doc`
                        ? "Booking..."
                        : preConsultEsi <= 2
                          ? `Fast-Track Book (${slot})`
                          : `Get Token & Book (${slot})`}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* 4. MY BOOKINGS & RATE DOCTOR AFTER VISIT */}
      {subTab === "bookings" && (
        <div className="space-y-4">
          {bookings.length === 0 ? (
            <div className="surface-card p-10 rounded-2xl text-center space-y-2">
              <CalendarCheck className="w-9 h-9 text-[#94A3B8] mx-auto" />
              <h3 className="text-sm font-bold text-[#0F172A]">No Bookings Yet</h3>
              <p className="text-xs text-[#64748B]">
                Book a hospital bed, diagnostic lab test, or doctor appointment to manage and rate your visits here.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {bookings.map((b) => {
                const draft = ratingDraft[b.id] || { stars: 5, review: "" };
                return (
                  <div key={b.id} className="surface-card p-5 rounded-2xl space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded bg-[#F0FDFA] text-[#0F766E] border border-[#CCFBF1] font-semibold">
                            {b.type}
                          </span>
                          {b.queueToken && (
                            <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded bg-[#0F172A] text-white">
                              Token {b.queueToken}
                            </span>
                          )}
                          {b.priority && (
                            <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200">
                              {b.priority}
                            </span>
                          )}
                        </div>
                        <h4 className="text-sm font-bold text-[#0F172A] mt-1.5">{b.providerName}</h4>
                        <p className="text-xs text-[#64748B]">{b.subtitle}</p>
                      </div>
                      <div className="text-right shrink-0">
                        <span className="text-xs font-bold text-[#0F766E] font-mono">
                          ₹{Number(b.amountInr || 0).toLocaleString()}
                        </span>
                        <span className="block text-[10px] text-[#059669] font-semibold">{b.status}</span>
                      </div>
                    </div>

                    {b.type === "doctor" && b.queueToken && (
                      <div className="p-3 rounded-xl bg-[#F0FDFA]/70 border border-[#CCFBF1] space-y-2 text-xs">
                        <div className="flex items-center justify-between">
                          <span className="font-mono text-[#0F766E]">
                            Serving <strong>T-{b.currentServingToken ?? 1}</strong> &middot; Est. wait{" "}
                            <strong>~{b.estWaitMinutes ?? 10} mins</strong>
                          </span>
                          <button
                            type="button"
                            disabled={busyId === `adv-${b.id}`}
                            onClick={() => advanceDoctorQueue(b)}
                            className="px-2.5 py-1 rounded-lg bg-white border border-[#99F6E4] text-[#0F766E] text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer hover:bg-[#CCFBF1]/40"
                          >
                            <BellRing className="w-3 h-3" />
                            <span>{busyId === `adv-${b.id}` ? "Updating..." : "Advance Queue"}</span>
                          </button>
                        </div>
                        {b.aiIntakeBrief && (
                          <p className="text-[11px] text-[#334155] bg-white/80 p-2 rounded-lg border border-[#E2E8F0]">
                            <strong>Doctor Pre-Consult Brief:</strong> {b.aiIntakeBrief}
                          </p>
                        )}
                      </div>
                    )}

                    {b.type === "doctor" && !b.rated && (
                      <div className="p-3 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] space-y-2">
                        <span className="text-[11px] font-semibold text-[#0F172A] block">
                          Visited? Rate this doctor:
                        </span>
                        <div className="flex items-center gap-1">
                          {[1, 2, 3, 4, 5].map((star) => (
                            <button
                              key={star}
                              type="button"
                              onClick={() =>
                                setRatingDraft((prev) => ({
                                  ...prev,
                                  [b.id]: { ...draft, stars: star },
                                }))
                              }
                              className="p-0.5 cursor-pointer"
                            >
                              <Star
                                className={`w-4 h-4 ${
                                  star <= draft.stars ? "fill-amber-400 text-amber-400" : "text-[#CBD5E1]"
                                }`}
                              />
                            </button>
                          ))}
                        </div>
                        <input
                          type="text"
                          placeholder="Share a quick review (optional)..."
                          value={draft.review}
                          onChange={(e) =>
                            setRatingDraft((prev) => ({
                              ...prev,
                              [b.id]: { ...draft, review: e.target.value },
                            }))
                          }
                          className="w-full px-3 py-1.5 rounded-lg border border-[#E2E8F0] bg-white text-xs"
                        />
                        <button
                          type="button"
                          disabled={busyId === `rate-${b.id}`}
                          onClick={() => submitDoctorRating(b)}
                          className="w-full py-1.5 rounded-lg bg-[#0F172A] hover:bg-[#1E293B] text-white text-xs font-semibold cursor-pointer"
                        >
                          {busyId === `rate-${b.id}` ? "Submitting..." : "Submit Doctor Rating"}
                        </button>
                      </div>
                    )}

                    {b.type === "doctor" && b.rated && (
                      <div className="text-xs text-[#059669] font-semibold inline-flex items-center gap-1.5">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Rated {b.userRating}/5 stars — thank you!</span>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </motion.section>
  );
}
