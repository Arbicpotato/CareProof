"use client";

import React, { useState, useEffect, useCallback } from "react";
import { motion } from "framer-motion";
import { ClipboardList, UserPlus, CheckCircle2, ArrowRight, XCircle, CalendarClock } from "lucide-react";
import { auth } from "@/lib/firebase";
import { authFetch } from "@/lib/authFetch";
import { DOCTORS_DIRECTORY } from "@/lib/careDirectory";
import { ShowToastFn } from "./types";

interface ReceptionBooking {
  id: string;
  patientName?: string;
  patientEmail?: string;
  type: "bed" | "lab" | "doctor";
  providerId: string;
  providerName: string;
  subtitle: string;
  status: string;
  queueToken?: string;
  createdAt: string;
}

interface ReceptionDeskTabProps {
  showToast: ShowToastFn;
}

export default function ReceptionDeskTab({ showToast }: ReceptionDeskTabProps) {
  const [bookings, setBookings] = useState<ReceptionBooking[]>([]);
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [abhaId, setAbhaId] = useState("");
  const [rescheduleSlot, setRescheduleSlot] = useState<Record<string, string>>({});

  const loadDesk = useCallback(async () => {
    try {
      const token = await auth.currentUser?.getIdToken();
      if (!token) return;
      const res = await fetch("/api/care/book?scope=all", {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) return;
      const data = await res.json();
      if (Array.isArray(data.bookings)) setBookings(data.bookings);
    } catch {
      // Silent load
    }
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const token = await auth.currentUser?.getIdToken();
        if (!token || !active) return;
        const res = await fetch("/api/care/book?scope=all", {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!res.ok || !active) return;
        const data = await res.json();
        if (active && Array.isArray(data.bookings)) setBookings(data.bookings);
      } catch {
        // Silent load
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const registerPatient = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await authFetch("/api/patients", { fullName, phone, abhaId: abhaId || undefined });
    const data = await res.json();
    if (res.ok && data.profile) {
      setFullName("");
      setPhone("");
      setAbhaId("");
      showToast(
        data.duplicateWarning
          ? `Registered ${data.profile.uhid} (${data.duplicateWarning})`
          : `Patient registered with ${data.profile.uhid}!`,
        data.duplicateWarning ? "info" : "success"
      );
    } else {
      showToast(data.error || "Registration failed.", "error");
    }
  };

  const checkIn = async (id: string) => {
    const res = await authFetch("/api/care/book", { action: "check_in", id });
    if (res.ok) {
      showToast("Patient checked in.", "success");
      await loadDesk();
    }
  };

  const advanceToken = async (doctorId: string, bookingId: string) => {
    const res = await authFetch("/api/care/book", { action: "advance_queue", doctorId, bookingId });
    const data = await res.json();
    if (res.ok) {
      showToast(`Serving Token T-${data.queue?.currentServingToken}`, "info");
      await loadDesk();
    }
  };

  const reschedule = async (id: string) => {
    const newSlot = rescheduleSlot[id] || "Tomorrow · 11:00 AM";
    const res = await authFetch("/api/care/book", { action: "reschedule_booking", id, newSlot });
    if (res.ok) {
      showToast(`Rescheduled to ${newSlot}`, "success");
      await loadDesk();
    }
  };

  const cancelAndPromote = async (id: string) => {
    const res = await authFetch("/api/care/book", { action: "cancel_booking", id });
    const data = await res.json();
    if (res.ok) {
      showToast(
        data.promotedWaitlistId
          ? "Booking cancelled — waitlisted patient automatically promoted!"
          : "Booking cancelled.",
        "info"
      );
      await loadDesk();
    }
  };

  return (
    <motion.section
      key="reception_desk"
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -8 }}
      transition={{ duration: 0.2 }}
      className="space-y-6"
    >
      {/* Front-Desk Patient Registration */}
      <div className="surface-card p-6 rounded-2xl space-y-4">
        <div className="border-b border-[#E5E7EB] pb-3">
          <h2 className="text-lg font-bold text-[#111827] flex items-center gap-2">
            <UserPlus className="w-5 h-5 text-[#0F766E]" />
            <span>Reception Desk — Registration, Check-In &amp; Queue Control</span>
          </h2>
          <p className="text-xs text-[#6B7280] mt-0.5">
            Register walk-in patients with UHID &amp; duplicate detection, check in arrivals, advance OPD tokens, and redistribute cancelled slots.
          </p>
        </div>

        <form onSubmit={registerPatient} className="flex flex-wrap gap-2 text-xs">
          <input
            type="text"
            placeholder="Patient Full Name"
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            required
            className="flex-1 px-3 py-2 rounded-xl border border-[#E5E7EB] bg-[#FAF9F6]"
          />
          <input
            type="text"
            placeholder="Phone Number"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            required
            className="w-40 px-3 py-2 rounded-xl border border-[#E5E7EB] bg-[#FAF9F6]"
          />
          <input
            type="text"
            placeholder="ABHA ID (optional)"
            value={abhaId}
            onChange={(e) => setAbhaId(e.target.value)}
            className="w-40 px-3 py-2 rounded-xl border border-[#E5E7EB] bg-[#FAF9F6]"
          />
          <button type="submit" className="px-4 py-2 rounded-xl bg-[#0F766E] text-white font-semibold cursor-pointer">
            Register &amp; Issue UHID
          </button>
        </form>
      </div>

      {/* Active OPD & Care Queue */}
      <div className="surface-card p-6 rounded-2xl space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-[#111827] flex items-center gap-2">
            <ClipboardList className="w-4 h-4 text-[#0F766E]" />
            <span>Active Appointments &amp; Queue ({bookings.length})</span>
          </h3>
          <button
            type="button"
            onClick={loadDesk}
            className="px-3 py-1.5 rounded-lg border border-[#E5E7EB] text-xs font-semibold cursor-pointer"
          >
            Refresh
          </button>
        </div>

        {bookings.length === 0 ? (
          <p className="text-xs text-[#6B7280]">No bookings in queue yet.</p>
        ) : (
          <div className="space-y-2.5">
            {bookings.slice(0, 20).map((b) => {
              const isDoc = b.type === "doctor" || DOCTORS_DIRECTORY.some((d) => d.id === b.providerId);
              return (
                <div key={b.id} className="p-3.5 rounded-xl border border-[#E5E7EB] bg-[#FAF9F6] flex flex-col lg:flex-row lg:items-center justify-between gap-3 text-xs">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-bold text-[#111827]">{b.patientName || b.patientEmail || "Patient"}</span>
                      {b.queueToken && (
                        <span className="px-2 py-0.5 rounded bg-[#0F766E] text-white font-mono text-[10px] font-bold">
                          {b.queueToken}
                        </span>
                      )}
                      <span className="px-2 py-0.5 rounded-full bg-white border border-[#E5E7EB] font-mono text-[10px]">
                        {b.status}
                      </span>
                    </div>
                    <p className="text-[#475569] mt-0.5">
                      {b.providerName} · {b.subtitle}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {b.status !== "Checked In" && b.status !== "Cancelled" && (
                      <button
                        type="button"
                        onClick={() => checkIn(b.id)}
                        className="px-2.5 py-1.5 rounded-lg bg-[#0F766E] text-white font-semibold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <CheckCircle2 className="w-3 h-3" />
                        <span>Check In</span>
                      </button>
                    )}
                    {isDoc && b.status !== "Cancelled" && (
                      <button
                        type="button"
                        onClick={() => advanceToken(b.providerId, b.id)}
                        className="px-2.5 py-1.5 rounded-lg bg-[#0F172A] text-white font-semibold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <ArrowRight className="w-3 h-3" />
                        <span>Call Next</span>
                      </button>
                    )}
                    <input
                      type="text"
                      placeholder="New slot"
                      value={rescheduleSlot[b.id] || ""}
                      onChange={(e) => setRescheduleSlot((p) => ({ ...p, [b.id]: e.target.value }))}
                      className="w-24 px-2 py-1 rounded-lg border border-[#E5E7EB] bg-white"
                    />
                    <button
                      type="button"
                      onClick={() => reschedule(b.id)}
                      className="px-2.5 py-1.5 rounded-lg border border-[#E5E7EB] bg-white font-semibold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <CalendarClock className="w-3 h-3" />
                      <span>Reschedule</span>
                    </button>
                    {b.status !== "Cancelled" && (
                      <button
                        type="button"
                        onClick={() => cancelAndPromote(b.id)}
                        className="px-2.5 py-1.5 rounded-lg bg-rose-50 text-rose-700 border border-rose-200 font-semibold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <XCircle className="w-3 h-3" />
                        <span>Cancel</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </motion.section>
  );
}
