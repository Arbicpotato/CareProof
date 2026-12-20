"use client";

import React, { useState, useEffect } from "react";
import dynamic from "next/dynamic";
import { motion } from "framer-motion";
import { collection, doc, addDoc, updateDoc } from "firebase/firestore";
import { auth, db } from "@/lib/firebase";
import { authFetch } from "@/lib/authFetch";
import { MapPin, Navigation, Phone, Search, Activity, AlertTriangle, Loader2, ShieldAlert, Droplets } from "lucide-react";
import { HospitalNode, type PatientProfile } from "@/lib/db";
import type { VitalPoint, BiGruVitalsResult } from "@/lib/sequenceModel";
import { Ambulance, ShowToastFn } from "./types";

const LiveMap = dynamic(() => import("@/components/LiveMap"), { ssr: false });

const initialHospitalsSeed: Omit<HospitalNode, "id">[] = [
  { name: "SevenHills Hospital, Marol", lat: 19.1156, lng: 72.8785, phone: "+91 22 6767 6767", address: "Marol Maroshi Road, Andheri East" },
  { name: "Kokilaben Dhirubhai Ambani Hospital, Andheri", lat: 19.1312, lng: 72.8252, phone: "+91 22 3099 9999", address: "Four Bungalows, Andheri West" },
  { name: "Lilavati Hospital & Research Centre, Bandra", lat: 19.0506, lng: 72.8277, phone: "+91 22 2675 1000", address: "A.S. Road, Bandra West" },
  { name: "Fortis Hospital, Mulund", lat: 19.1678, lng: 72.9554, phone: "+91 22 4111 4111", address: "Mulund Goregaon Link Road" },
  { name: "Apollo Hospitals, Navi Mumbai", lat: 19.0194, lng: 73.0180, phone: "+91 22 3350 3350", address: "Parsik Hill Road, Sector 23, Belapur" },
];

function getDistanceFromLatLonInKm(lat1: number, lon1: number, lat2: number, lon2: number) {
  const R = 6371;
  const dLat = (lat2 - lat1) * (Math.PI / 180);
  const dLon = (lon2 - lon1) * (Math.PI / 180);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1 * (Math.PI / 180)) * Math.cos(lat2 * (Math.PI / 180)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

const SIM_STEPS = 10;
const AVG_SPEED_KMH = 30; // assumed city speed for the ETA
type Point = [number, number];

const legKm = (a: Point, b: Point) => getDistanceFromLatLonInKm(a[0], a[1], b[0], b[1]);

// SIM_STEPS + 1 points from start to end, one of them exactly at the patient if there is one.
function buildRoute(start: Point, patient: Point | null, end: Point): Point[] {
  const line = (from: Point, to: Point, n: number): Point[] =>
    Array.from({ length: n + 1 }, (_, i) => [
      from[0] + ((to[0] - from[0]) * i) / n,
      from[1] + ((to[1] - from[1]) * i) / n,
    ]);
  if (!patient) return line(start, end, SIM_STEPS);
  const toPatient = legKm(start, patient);
  const share = toPatient / (toPatient + legKm(patient, end) || 1);
  const n = Math.min(SIM_STEPS - 1, Math.max(1, Math.round(share * SIM_STEPS)));
  return [...line(start, patient, n), ...line(patient, end, SIM_STEPS - n).slice(1)];
}

interface AmbulanceDispatchTabProps {
  ambulances: Ambulance[];
  hospitals: HospitalNode[];
  showToast: ShowToastFn;
}

export default function AmbulanceDispatchTab({
  ambulances,
  hospitals,
  showToast,
}: AmbulanceDispatchTabProps) {
  const [selectedAmbulanceId, setSelectedAmbulanceId] = useState<string>("");
  const [selectedHospitalId, setSelectedHospitalId] = useState<string>("");
  const [isSimulating, setIsSimulating] = useState(false);
  const [simIntervalId, setSimIntervalId] = useState<NodeJS.Timeout | null>(null);
  const [newAmbVehicle, setNewAmbVehicle] = useState("");
  const [newAmbDriver, setNewAmbDriver] = useState("");
  const [newAmbPhone, setNewAmbPhone] = useState("");
  const [userLat, setUserLat] = useState<number | null>(null);
  const [userLng, setUserLng] = useState<number | null>(null);
  const [hospitalSearchQuery, setHospitalSearchQuery] = useState("");
  const [isDetectingLocation, setIsDetectingLocation] = useState(false);
  const [liveGpsWatchId, setLiveGpsWatchId] = useState<number | null>(null);
  const [isCallingId, setIsCallingId] = useState<string | null>(null);
  const [dispatchPatientPhone, setDispatchPatientPhone] = useState("");
  const [trip, setTrip] = useState<{ ambId: string; hospId?: string; route: Point[] } | null>(null);
  const [vitalsPreset, setVitalsPreset] = useState<"stable" | "shock" | "sepsis">("shock");
  const [vitalsSequence, setVitalsSequence] = useState<VitalPoint[]>([
    { timestampLabel: "-45m", spo2: 96, heartRate: 88, systolicBp: 114, tempC: 37.2 },
    { timestampLabel: "-30m", spo2: 94, heartRate: 102, systolicBp: 104, tempC: 37.4 },
    { timestampLabel: "-15m", spo2: 91, heartRate: 116, systolicBp: 94, tempC: 37.6 },
    { timestampLabel: "Now", spo2: 88, heartRate: 128, systolicBp: 86, tempC: 37.8 },
  ]);
  const [isVitalsRunning, setIsVitalsRunning] = useState(false);
  const [vitalsResult, setVitalsResult] = useState<(BiGruVitalsResult & { erAlertLogged?: boolean }) | null>(null);
  const [breakGlassUid, setBreakGlassUid] = useState("");
  const [breakGlassProfile, setBreakGlassProfile] = useState<PatientProfile | null>(null);
  const [bloodGroupFilter, setBloodGroupFilter] = useState("O+");
  const [bloodEnquiries, setBloodEnquiries] = useState<string[]>([]);

  const BLOOD_BANKS = [
    { id: "bb1", name: "KEM Hospital Blood Bank", city: "Parel, Mumbai", phone: "+91 22 2410 7000", groups: ["O+", "O-", "A+", "B+", "AB+"] },
    { id: "bb2", name: "Indian Red Cross Society Blood Bank", city: "Fort, Mumbai", phone: "+91 22 2266 3560", groups: ["O+", "A+", "A-", "B+", "B-", "AB-"] },
    { id: "bb3", name: "Kokilaben Blood Centre", city: "Andheri West", phone: "+91 22 4269 6969", groups: ["O+", "O-", "A+", "B+", "AB+", "AB-"] },
  ];

  const runBreakGlassLookup = async (e: React.FormEvent) => {
    e.preventDefault();
    const token = await auth.currentUser?.getIdToken();
    if (!token) return;
    const target = breakGlassUid.trim() || auth.currentUser?.uid || "";
    const res = await fetch(`/api/patients?patientUid=${encodeURIComponent(target)}&breakGlass=true`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    const data = await res.json();
    if (res.ok) {
      setBreakGlassProfile(data.profile || null);
      showToast(
        data.profile
          ? "Break-glass emergency summary loaded & audited."
          : "No patient profile found for UID (break-glass attempt audited).",
        "info"
      );
    } else {
      showToast(data.error || "Break-glass access denied.", "error");
    }
  };

  const applyVitalsPreset = (preset: "stable" | "shock" | "sepsis") => {
    setVitalsPreset(preset);
    if (preset === "stable") {
      setVitalsSequence([
        { timestampLabel: "-45m", spo2: 98, heartRate: 76, systolicBp: 122, tempC: 36.9 },
        { timestampLabel: "-30m", spo2: 98, heartRate: 78, systolicBp: 120, tempC: 36.9 },
        { timestampLabel: "-15m", spo2: 97, heartRate: 79, systolicBp: 118, tempC: 37.0 },
        { timestampLabel: "Now", spo2: 98, heartRate: 77, systolicBp: 120, tempC: 37.0 },
      ]);
    } else if (preset === "shock") {
      setVitalsSequence([
        { timestampLabel: "-45m", spo2: 96, heartRate: 88, systolicBp: 114, tempC: 37.2 },
        { timestampLabel: "-30m", spo2: 94, heartRate: 102, systolicBp: 104, tempC: 37.4 },
        { timestampLabel: "-15m", spo2: 91, heartRate: 116, systolicBp: 94, tempC: 37.6 },
        { timestampLabel: "Now", spo2: 88, heartRate: 128, systolicBp: 86, tempC: 37.8 },
      ]);
    } else {
      setVitalsSequence([
        { timestampLabel: "-45m", spo2: 95, heartRate: 98, systolicBp: 112, tempC: 38.1 },
        { timestampLabel: "-30m", spo2: 94, heartRate: 110, systolicBp: 106, tempC: 38.6 },
        { timestampLabel: "-15m", spo2: 93, heartRate: 120, systolicBp: 98, tempC: 39.0 },
        { timestampLabel: "Now", spo2: 92, heartRate: 126, systolicBp: 92, tempC: 39.3 },
      ]);
    }
  };

  const runBiGruTelemetry = async () => {
    setIsVitalsRunning(true);
    try {
      const targetHosp = hospitals.find((h) => h.id === effectiveHospitalId);
      const targetAmb = ambulances.find((a) => a.id === effectiveAmbulanceId);
      const res = await authFetch("/api/vitals-ew", {
        sequence: vitalsSequence,
        ambulanceVehicle: targetAmb?.vehicleNumber || "MH-02-AMB-108",
        hospitalId: targetHosp?.id,
        hospitalName: targetHosp?.name || "Receiving ER",
        autoAlertEr: true,
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setVitalsResult(data);
        if (data.erAlertLogged) {
          showToast(`Bi-GRU ER Alert dispatched to ${targetHosp?.name || "Receiving ER"}!`, "info");
        } else {
          showToast(`Bi-GRU telemetry analyzed (${data.deteriorationRisk}% risk).`, "success");
        }
      } else {
        showToast(data.error || "Bi-GRU telemetry failed.", "error");
      }
    } catch {
      showToast("Failed to run Bi-GRU vitals model.", "error");
    } finally {
      setIsVitalsRunning(false);
    }
  };

  const effectiveAmbulanceId = ambulances.some((a) => a.id === selectedAmbulanceId)
    ? selectedAmbulanceId
    : ambulances[0]?.id || "";
  const effectiveHospitalId = hospitals.some((h) => h.id === selectedHospitalId)
    ? selectedHospitalId
    : hospitals[0]?.id || "";

  useEffect(() => {
    return () => {
      if (simIntervalId) clearInterval(simIntervalId);
    };
  }, [simIntervalId]);

  const detectUserLocation = () => {
    if (!navigator.geolocation) {
      showToast("Geolocation unavailable. Defaulting to Central Mumbai.", "info");
      setUserLat(19.0760);
      setUserLng(72.8777);
      return;
    }

    setIsDetectingLocation(true);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setUserLat(position.coords.latitude);
        setUserLng(position.coords.longitude);
        setIsDetectingLocation(false);
        showToast("GPS coordinates acquired.", "success");
      },
      (error) => {
        console.warn("Geolocation access denied or failed: ", error.message);
        showToast("Location access denied. Using Santacruz, Mumbai coordinates.", "info");
        setUserLat(19.0760);
        setUserLng(72.8777);
        setIsDetectingLocation(false);
      },
      { enableHighAccuracy: true, timeout: 5000 }
    );
  };

  const startTransitSimulation = async () => {
    if (isSimulating) return;

    const targetAmb = ambulances.find((a) => a.id === effectiveAmbulanceId) || ambulances[0];
    if (!targetAmb || !targetAmb.id) {
      showToast("Register or select an ambulance first.", "error");
      return;
    }

    const targetHosp = hospitals.find((h) => h.id === effectiveHospitalId) || hospitals[0];
    if (!targetHosp) {
      showToast("Register or select a destination hospital first.", "error");
      return;
    }

    const ambId = targetAmb.id;
    setIsSimulating(true);

    await addDoc(collection(db, "logs"), {
      type: "transit",
      message: `Emergency Ambulance ${targetAmb.vehicleNumber} dispatched to ${targetHosp.name}. GPS beacon initialized.`,
      timestamp: new Date().toISOString(),
    });

    if (dispatchPatientPhone.trim()) {
      authFetch("/api/notify-patient", {
        eventType: "ambulance_dispatch",
        patientPhone: dispatchPatientPhone.trim(),
        ambulanceVehicle: targetAmb.vehicleNumber,
        driverName: targetAmb.driverName,
        driverPhone: targetAmb.driverPhone,
        hospitalName: targetHosp.name,
      })
        .then((r) => r.json())
        .then((d) => {
          if (d?.deliveryStatus === "sent") {
            showToast(`Instant ${d.deliveryChannel} alert sent to patient.`, "success");
          }
        })
        .catch(() => null);
    }

    const startLat = targetAmb.lat || 19.0760;
    const startLng = targetAmb.lng || 72.8777;
    const patient: Point | null = userLat !== null && userLng !== null ? [userLat, userLng] : null;
    const dynamicRoute = buildRoute([startLat, startLng], patient, [targetHosp.lat, targetHosp.lng]);
    setTrip({ ambId, hospId: targetHosp.id, route: dynamicRoute });

    let currentStep = targetAmb.step || 0;
    if (currentStep >= dynamicRoute.length - 1) {
      currentStep = 0;
    }

    const interval = setInterval(async () => {
      currentStep++;
      if (currentStep >= dynamicRoute.length) {
        clearInterval(interval);
        setIsSimulating(false);
        setSimIntervalId(null);

        await updateDoc(doc(db, "ambulances", ambId), {
          status: "Arrived",
          step: dynamicRoute.length - 1,
          lat: targetHosp.lat,
          lng: targetHosp.lng,
        });

        await addDoc(collection(db, "logs"), {
          type: "transit",
          message: `Ambulance ${targetAmb.vehicleNumber} has arrived safely at ${targetHosp.name}. Transit complete.`,
          timestamp: new Date().toISOString(),
        });
        return;
      }

      const [lat, lng] = dynamicRoute[currentStep];
      await updateDoc(doc(db, "ambulances", ambId), {
        lat,
        lng,
        status: "In Transit",
        step: currentStep,
      });
    }, 2000);

    setSimIntervalId(interval);
  };

  const stopTransitSimulation = async () => {
    if (simIntervalId) {
      clearInterval(simIntervalId);
      setSimIntervalId(null);
    }
    setIsSimulating(false);
    setTrip(null);

    const targetAmb = ambulances.find((a) => a.id === effectiveAmbulanceId) || ambulances[0];
    if (targetAmb && targetAmb.id) {
      await updateDoc(doc(db, "ambulances", targetAmb.id), {
        status: "Standby",
        step: 0,
      });

      await addDoc(collection(db, "logs"), {
        type: "transit",
        message: `Ambulance ${targetAmb.vehicleNumber} transit aborted. GPS tracking switched to standby.`,
        timestamp: new Date().toISOString(),
      });
    }
  };

  const registerAmbulance = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newAmbVehicle.trim() || !newAmbDriver.trim() || !newAmbPhone.trim()) {
      showToast("Enter vehicle number, driver name, and phone.", "error");
      return;
    }
    try {
      const ref = await addDoc(collection(db, "ambulances"), {
        vehicleNumber: newAmbVehicle.trim().toUpperCase(),
        driverName: newAmbDriver.trim(),
        driverPhone: newAmbPhone.trim(),
        lat: userLat ?? 19.0760,
        lng: userLng ?? 72.8777,
        status: "Standby",
        step: 0,
      });
      setSelectedAmbulanceId(ref.id);
      setNewAmbVehicle("");
      setNewAmbDriver("");
      setNewAmbPhone("");
      showToast("Ambulance unit registered to live fleet.", "success");
    } catch (err) {
      console.error("Failed to register ambulance:", err);
      showToast("Could not register ambulance.", "error");
    }
  };

  const initiateRealTimeCall = async (params: {
    id: string;
    targetName: string;
    targetPhone: string;
    contextLabel: string;
    ambulanceVehicle?: string;
    hospitalName?: string;
  }) => {
    setIsCallingId(params.id);
    try {
      const res = await authFetch("/api/call", {
        targetName: params.targetName,
        targetPhone: params.targetPhone,
        callerName: "CareProof Coordinator",
        contextLabel: params.contextLabel,
        ambulanceVehicle: params.ambulanceVehicle,
        hospitalName: params.hospitalName,
      });
      const data = await res.json();
      if (res.ok && data.callStatus === "bridged_twilio") {
        showToast(`Voice call bridged to ${params.targetName} (${params.targetPhone}).`, "success");
      } else {
        showToast(`Call logged to dispatch stream. Opening dialer for ${params.targetPhone}.`, "info");
        if (typeof window !== "undefined") {
          window.open(`tel:${params.targetPhone}`, "_self");
        }
      }
    } catch (err) {
      console.error("Call initiation failed:", err);
      showToast("Could not reach call bridge; opening device dialer.", "info");
      if (typeof window !== "undefined") {
        window.open(`tel:${params.targetPhone}`, "_self");
      }
    } finally {
      setIsCallingId(null);
    }
  };

  const toggleLiveGpsTracking = () => {
    if (liveGpsWatchId !== null) {
      navigator.geolocation.clearWatch(liveGpsWatchId);
      setLiveGpsWatchId(null);
      showToast("Live GPS telemetry broadcast stopped.", "info");
      return;
    }
    const targetAmb = ambulances.find((a) => a.id === effectiveAmbulanceId);
    if (!targetAmb?.id || !navigator.geolocation) {
      showToast("Select an ambulance unit and ensure browser geolocation is enabled.", "error");
      return;
    }
    const ambId = targetAmb.id;
    const watchId = navigator.geolocation.watchPosition(
      async (pos) => {
        await updateDoc(doc(db, "ambulances", ambId), {
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          status: "In Transit",
        }).catch(() => null);
      },
      () => {
        showToast("GPS watch permission denied.", "error");
      },
      { enableHighAccuracy: true, maximumAge: 3000 }
    );
    setLiveGpsWatchId(watchId);
    showToast(`Live GPS tracking active for ${targetAmb.vehicleNumber}.`, "success");
  };

  const selectedAmb = ambulances.find((a) => a.id === effectiveAmbulanceId);
  const selectedHosp = hospitals.find((h) => h.id === effectiveHospitalId);

  const activeTrip = trip && trip.ambId === selectedAmb?.id && trip.hospId === selectedHosp?.id ? trip : null;
  const route =
    activeTrip?.route ??
    (selectedAmb && selectedHosp
      ? buildRoute(
          [selectedAmb.lat, selectedAmb.lng],
          userLat !== null && userLng !== null ? [userLat, userLng] : null,
          [selectedHosp.lat, selectedHosp.lng]
        )
      : undefined);
  const remaining = route?.slice(activeTrip ? selectedAmb?.step || 0 : 0) ?? [];
  const remainingKm = remaining.slice(1).reduce((sum, p, i) => sum + legKm(remaining[i], p), 0);

  return (
    <motion.section
      key="ambulance"
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -8 }}
      transition={{ duration: 0.2 }}
      className="space-y-6"
    >
      <div className="surface-card p-6 rounded-2xl flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <div className="space-y-1">
          <h3 className="text-base font-semibold flex items-center gap-2 text-[#0E1C31]">
            <span className="w-2 h-2 rounded-full bg-[#0FA38A]" />
            <span>GPS Ambulance Telemetry &amp; Hospital Routing</span>
          </h3>
          <p className="text-xs text-[#6B7280] max-w-2xl leading-relaxed">
            Computes spherical distances using the Haversine algorithm to locate your nearest partner hospital and
            dispatch live clinical transit.
          </p>
        </div>

        <div className="shrink-0">
          {userLat && userLng ? (
            <div className="bg-[#FAF9F6] border border-[#E5E7EB] px-4 py-2.5 rounded-xl text-xs font-mono text-[#0E1C31] flex items-center gap-2">
              <MapPin className="w-3.5 h-3.5 text-[#0A8571]" />
              <span>
                {userLat.toFixed(4)}°N, {userLng.toFixed(4)}°E
              </span>
            </div>
          ) : (
            <button
              type="button"
              onClick={detectUserLocation}
              disabled={isDetectingLocation}
              className="bg-[#0A8571] hover:bg-[#076B5B] text-white font-semibold px-4 py-2.5 rounded-xl text-xs inline-flex items-center gap-2 transition-colors disabled:opacity-50 cursor-pointer"
            >
              <Navigation className="w-3.5 h-3.5" />
              <span>{isDetectingLocation ? "Locating..." : "Detect Nearest Hospital"}</span>
            </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Fleet & Simulator */}
        <div className="lg:col-span-1 space-y-6">
          <div className="surface-card p-5 rounded-2xl space-y-4">
            <span className="text-xs font-mono font-semibold text-[#6B7280] block uppercase tracking-wider">
              Active Ambulance Fleet
            </span>
            <div className="space-y-3">
              {ambulances.map((amb) => {
                const isSelected = effectiveAmbulanceId === amb.id;
                return (
                  <div
                    key={amb.id}
                    role="button"
                    tabIndex={0}
                    onClick={() => amb.id && setSelectedAmbulanceId(amb.id)}
                    onKeyDown={(e) => {
                      // ignore keys coming from the Call button inside the card
                      if (e.target !== e.currentTarget || (e.key !== "Enter" && e.key !== " ")) return;
                      e.preventDefault();
                      if (amb.id) setSelectedAmbulanceId(amb.id);
                    }}
                    className={`w-full text-left p-4 rounded-xl border transition-colors flex flex-col space-y-2.5 cursor-pointer ${
                      isSelected
                        ? "bg-[#F0FDFA] text-[#0E1C31] border-[#0A8571] ring-1 ring-[#0A8571]/20"
                        : "bg-[#FAF9F6] hover:bg-[#F3F1EC] text-[#0E1C31] border-[#E5E7EB]"
                    }`}
                  >
                    <div className="flex items-center justify-between w-full">
                      <span className="text-xs font-semibold font-mono">{amb.vehicleNumber}</span>
                      <span
                        className={`text-[10px] font-semibold uppercase px-2 py-0.5 rounded-full border ${
                          amb.status === "In Transit" || amb.status === "en_route"
                            ? "bg-[#F0FDFA] text-[#0A8571] border-[#99F6E4]"
                            : amb.status === "Arrived"
                              ? "bg-[#ECFDF5] text-[#047857] border-[#A7F3D0]"
                              : "bg-amber-50 text-amber-700 border-amber-200"
                        }`}
                      >
                        {amb.status}
                      </span>
                    </div>

                    <div className="text-xs">
                      <div className="text-[#4B5563]">
                        Driver: <span className="font-semibold text-[#0E1C31]">{amb.driverName}</span>
                      </div>
                      <div className={`mt-0.5 font-mono text-[11px] ${isSelected ? "text-[#0A8571]" : "text-[#6B7280]"}`}>
                        {amb.lat.toFixed(4)}, {amb.lng.toFixed(4)}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        initiateRealTimeCall({
                          id: amb.id || amb.vehicleNumber,
                          targetName: amb.driverName,
                          targetPhone: amb.driverPhone,
                          contextLabel: "Ambulance Driver",
                          ambulanceVehicle: amb.vehicleNumber,
                          hospitalName: selectedHosp?.name,
                        });
                      }}
                      disabled={isCallingId === (amb.id || amb.vehicleNumber)}
                      className={`w-full py-1.5 rounded-lg text-[11px] font-semibold text-center border inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                        isSelected
                          ? "bg-[#0A8571] border-[#0A8571] text-white hover:bg-[#0D625B]"
                          : "bg-white border-[#E5E7EB] text-[#0E1C31] hover:bg-[#FAF9F6]"
                      }`}
                    >
                      <Phone className="w-3 h-3" />
                      <span>{isCallingId === (amb.id || amb.vehicleNumber) ? "Calling..." : "Call Driver (Live)"}</span>
                    </button>
                  </div>
                );
              })}
            </div>
          </div>

          {ambulances.length > 0 && effectiveAmbulanceId && (
            <div className="surface-card p-5 rounded-2xl space-y-4">
              <div>
                <h3 className="text-xs font-bold text-[#0E1C31] uppercase tracking-wider font-mono">
                  Emergency Dispatch Control
                </h3>
                <p className="text-[11px] text-[#64748B] mt-1">
                  Route {selectedAmb?.driverName || "selected unit"} to the selected destination hospital.
                </p>
              </div>

              <div className="space-y-1.5">
                <div className="flex justify-between text-[11px] font-semibold text-[#475569] tabular-nums">
                  <span>Transit Progress</span>
                  <span>{Math.round(((selectedAmb?.step || 0) / 10) * 100)}%</span>
                </div>
                <div className="w-full bg-[#F1F5F9] h-1.5 rounded-full overflow-hidden">
                  <div
                    className="bg-[#0A8571] h-full rounded-full transition-all duration-300"
                    style={{ width: `${Math.round(((selectedAmb?.step || 0) / 10) * 100)}%` }}
                  />
                </div>
                <div className="flex justify-between text-[10px] text-[#64748B] font-mono">
                  <span>{selectedAmb?.vehicleNumber || "Unit"}</span>
                  <span className="truncate max-w-[150px]">{selectedHosp?.name || "Select Hospital"}</span>
                </div>
              </div>

              {route && (
                <div className="flex justify-between text-xs font-semibold text-[#0E1C31] tabular-nums">
                  <span>ETA {Math.ceil((remainingKm / AVG_SPEED_KMH) * 60)} min</span>
                  <span>{remainingKm.toFixed(2)} km to ER</span>
                </div>
              )}

              <div className="space-y-2">
                <input
                  type="tel"
                  placeholder="Patient phone for SMS/WhatsApp alert (optional)"
                  value={dispatchPatientPhone}
                  onChange={(e) => setDispatchPatientPhone(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-[#E2E8F0] text-xs font-mono focus:outline-none focus:ring-2 focus:ring-[#0A8571]"
                />
                {isSimulating ? (
                  <button
                    type="button"
                    onClick={stopTransitSimulation}
                    className="w-full bg-rose-600 hover:bg-rose-700 text-white py-2.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer"
                  >
                    Abort &amp; Standby
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={startTransitSimulation}
                    className="w-full bg-[#0A8571] hover:bg-[#076B5B] text-white py-2.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer"
                  >
                    Dispatch Selected Unit
                  </button>
                )}
                <button
                  type="button"
                  onClick={toggleLiveGpsTracking}
                  className={`w-full py-2 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
                    liveGpsWatchId !== null
                      ? "bg-emerald-50 border-emerald-300 text-emerald-800"
                      : "bg-white border-[#E2E8F0] text-[#0E1C31] hover:bg-[#F8FAFC]"
                  }`}
                >
                  {liveGpsWatchId !== null ? "Stop Live GPS Broadcast" : "Stream Live Device GPS"}
                </button>
              </div>
            </div>
          )}

          {/* Register New Ambulance Unit */}
          <form onSubmit={registerAmbulance} className="surface-card p-5 rounded-2xl space-y-3">
            <h3 className="text-xs font-bold text-[#0E1C31] uppercase tracking-wider font-mono">
              Register Ambulance Unit
            </h3>
            <input
              type="text"
              placeholder="Vehicle No. (e.g. MH-01-AX-9001)"
              value={newAmbVehicle}
              onChange={(e) => setNewAmbVehicle(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-[#E2E8F0] text-xs font-mono focus:outline-none focus:ring-2 focus:ring-[#0A8571]"
            />
            <input
              type="text"
              placeholder="Driver Name"
              value={newAmbDriver}
              onChange={(e) => setNewAmbDriver(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-[#E2E8F0] text-xs focus:outline-none focus:ring-2 focus:ring-[#0A8571]"
            />
            <input
              type="text"
              placeholder="Driver Phone"
              value={newAmbPhone}
              onChange={(e) => setNewAmbPhone(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-[#E2E8F0] text-xs focus:outline-none focus:ring-2 focus:ring-[#0A8571]"
            />
            <button
              type="submit"
              className="w-full py-2 bg-[#0E1C31] hover:bg-[#1E293B] text-white rounded-lg text-xs font-semibold transition-colors cursor-pointer"
            >
              Add to Live Fleet
            </button>
          </form>
        </div>

        {/* Map & Hospital Locator */}
        <div className="lg:col-span-2 space-y-6">
          <div className="surface-card p-5 rounded-2xl space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-[#E5E7EB] pb-3">
              <div>
                <h3 className="text-sm font-bold text-[#0E1C31]">Live Interactive Map</h3>
                <p className="text-[11px] text-[#6B7280]">Real-time telemetry coordinates</p>
              </div>
              {selectedAmb && (
                <span className="text-[11px] font-mono text-[#4B5563]">
                  {selectedAmb.lat.toFixed(5)}°N, {selectedAmb.lng.toFixed(5)}°E
                </span>
              )}
            </div>

            {selectedAmb ? (
              <LiveMap
                lat={selectedAmb.lat}
                lng={selectedAmb.lng}
                driverName={selectedAmb.driverName}
                vehicleNumber={selectedAmb.vehicleNumber}
                hospitalLat={selectedHosp?.lat}
                hospitalLng={selectedHosp?.lng}
                hospitalName={selectedHosp?.name}
                userLat={userLat || undefined}
                userLng={userLng || undefined}
                route={route}
              />
            ) : (
              <div className="w-full h-96 rounded-2xl bg-[#F3F1EC] flex items-center justify-center text-xs text-[#6B7280]">
                Initializing map...
              </div>
            )}
          </div>

          <div className="surface-card p-5 rounded-2xl space-y-4">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-[#E5E7EB] pb-3">
              <div>
                <h3 className="text-sm font-bold text-[#0E1C31]">Partner Hospital Locator</h3>
                <p className="text-[11px] text-[#6B7280]">Haversine distance routing</p>
              </div>

              <div className="relative">
                <Search className="absolute left-3 top-2.5 w-3.5 h-3.5 text-[#6B7280]" />
                <input
                  type="text"
                  placeholder="Search hospital..."
                  value={hospitalSearchQuery}
                  onChange={(e) => setHospitalSearchQuery(e.target.value)}
                  className="pl-8 pr-3 py-1.5 rounded-xl border border-[#E5E7EB] focus:outline-none focus:ring-2 focus:ring-[#0A8571] text-xs w-56"
                />
              </div>
            </div>

            {hospitals.length === 0 ? (
              <div className="py-8 text-center space-y-3">
                <p className="text-xs text-[#64748B]">No partner hospitals registered in Firestore yet.</p>
                <button
                  type="button"
                  onClick={async () => {
                    for (const h of initialHospitalsSeed) {
                      await addDoc(collection(db, "hospitals"), h);
                    }
                    showToast("Partner hospitals registered in Firestore.", "success");
                  }}
                  className="px-4 py-2 bg-[#0A8571] hover:bg-[#076B5B] text-white rounded-lg text-xs font-semibold cursor-pointer"
                >
                  Register Partner Hospitals
                </button>
              </div>
            ) : (
              (() => {
                const filtered = hospitals.filter(
                  (h) =>
                    h.name.toLowerCase().includes(hospitalSearchQuery.toLowerCase()) ||
                    h.address.toLowerCase().includes(hospitalSearchQuery.toLowerCase())
                );
                const computedHospitals = filtered.map((h) => ({
                  ...h,
                  distance:
                    userLat !== null && userLng !== null
                      ? getDistanceFromLatLonInKm(userLat, userLng, h.lat, h.lng)
                      : null,
                }));
                if (userLat !== null && userLng !== null) {
                  computedHospitals.sort((a, b) => (a.distance || 0) - (b.distance || 0));
                }
                const minDistanceHospId =
                  computedHospitals.length && userLat !== null ? computedHospitals[0].id : null;

                return (
                  <div className="space-y-3 max-h-72 overflow-y-auto pr-1">
                    {computedHospitals.map((h) => {
                      const isTarget = effectiveHospitalId === h.id;
                      const isNearest = h.id === minDistanceHospId;

                      return (
                        <div
                          key={h.id}
                          className={`border rounded-xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-4 transition-colors ${
                            isTarget ? "bg-[#F0FDFA] border-[#99F6E4]" : "bg-[#FAF9F6] border-[#E5E7EB] hover:bg-[#F3F1EC]"
                          }`}
                        >
                          <div className="space-y-1">
                            <div className="flex items-center flex-wrap gap-2">
                              <span className="text-xs font-semibold text-[#0E1C31]">{h.name}</span>
                              {isNearest && (
                                <span className="text-[10px] font-semibold bg-[#ECFDF5] text-[#0FA38A] border border-[#A7F3D0] px-2 py-0.5 rounded-full">
                                  Nearest
                                </span>
                              )}
                              {isTarget && (
                                <span className="text-[10px] font-semibold bg-[#0A8571] text-white px-2 py-0.5 rounded-full">
                                  Selected Destination
                                </span>
                              )}
                            </div>
                            <span className="text-[11px] text-[#6B7280] block">{h.address}</span>
                            <span className="text-[11px] font-mono text-[#6B7280] block">{h.phone}</span>
                            {h.availableIcuBeds !== undefined && (
                              <span className="text-[11px] font-semibold text-[#0A8571] block">
                                ICU beds available: {h.availableIcuBeds}
                              </span>
                            )}
                          </div>

                          <div className="flex items-center gap-4 shrink-0">
                            {h.distance !== null && (
                              <div className="text-right tabular-nums">
                                <span className="text-[10px] text-[#6B7280] block">Distance</span>
                                <span className="text-xs font-bold text-[#0E1C31] font-mono">
                                  {h.distance.toFixed(2)} km
                                </span>
                              </div>
                            )}

                            <button
                              type="button"
                              onClick={() =>
                                initiateRealTimeCall({
                                  id: h.id || h.name,
                                  targetName: h.name,
                                  targetPhone: h.phone,
                                  contextLabel: "Hospital Desk",
                                  hospitalName: h.name,
                                })
                              }
                              className="px-2.5 py-2 rounded-lg text-xs font-semibold border border-[#E2E8F0] bg-white hover:bg-[#F8FAFC] text-[#0E1C31] inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Phone className="w-3 h-3 text-[#0A8571]" />
                              <span>Call</span>
                            </button>
                            <button
                              type="button"
                              onClick={async () => {
                                if (!h.id) return;
                                setSelectedHospitalId(h.id);
                                await addDoc(collection(db, "logs"), {
                                  type: "transit",
                                  message: `Target emergency hospital set to ${h.name}. Coordinates loaded to fleet telemetry.`,
                                  timestamp: new Date().toISOString(),
                                });
                                showToast(`Destination set to ${h.name}`, "success");
                              }}
                              className={`px-3 py-2 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                                isTarget
                                  ? "bg-[#0A8571] border-[#0A8571] text-white"
                                  : "bg-white border-[#E5E7EB] text-[#0E1C31] hover:bg-[#F3F1EC]"
                              }`}
                            >
                              {isTarget ? "Destination Set" : "Set Destination"}
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                );
              })()
            )}
          </div>
        </div>
      </div>

      {/* Bi-GRU ICU / Ambulance Vitals Deterioration Early Warning */}
      <div className="surface-card p-6 rounded-2xl space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-[#0E1C31] flex items-center gap-2">
              <Activity className="w-4 h-4 text-[#0A8571]" />
              <span>Bi-GRU Transit Vitals Early Warning (15-min Sequence)</span>
            </h3>
            <p className="text-xs text-[#6B7280] mt-0.5">
              Bidirectional GRU sequence model over SpO2, HR, Systolic BP, and Temp to predict deterioration en route and auto-alert the receiving ER.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={vitalsPreset}
              onChange={(e) => applyVitalsPreset(e.target.value as "stable" | "shock" | "sepsis")}
              className="px-3 py-2 bg-[#FAF9F6] border border-[#E5E7EB] rounded-xl text-xs font-medium text-[#0E1C31] outline-none"
            >
              <option value="shock">Hypoxia &amp; Shock Trajectory</option>
              <option value="sepsis">Sepsis / Febrile Tachycardia</option>
              <option value="stable">Stable Transit Corridor</option>
            </select>
            <button
              type="button"
              onClick={runBiGruTelemetry}
              disabled={isVitalsRunning}
              className="px-4 py-2 bg-[#0A8571] hover:bg-[#076B5B] disabled:opacity-60 text-white rounded-xl text-xs font-semibold inline-flex items-center gap-2 cursor-pointer transition-colors"
            >
              {isVitalsRunning ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Activity className="w-3.5 h-3.5" />}
              <span>{isVitalsRunning ? "Evaluating..." : "Run Bi-GRU Model"}</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {vitalsSequence.map((pt, idx) => (
            <div key={pt.timestampLabel} className="p-3 rounded-xl bg-[#FAF9F6] border border-[#E5E7EB] text-xs space-y-1">
              <div className="font-mono font-bold text-[#0A8571]">{pt.timestampLabel}</div>
              <div className="flex justify-between text-[#475569]">
                <span>SpO2:</span>
                <span className="font-mono font-semibold text-[#0E1C31]">{pt.spo2}%</span>
              </div>
              <div className="flex justify-between text-[#475569]">
                <span>HR:</span>
                <span className="font-mono font-semibold text-[#0E1C31]">{pt.heartRate} bpm</span>
              </div>
              <div className="flex justify-between text-[#475569]">
                <span>SBP:</span>
                <span className="font-mono font-semibold text-[#0E1C31]">{pt.systolicBp} mmHg</span>
              </div>
              <div className="flex justify-between text-[#475569]">
                <span>Temp:</span>
                <span className="font-mono font-semibold text-[#0E1C31]">{pt.tempC.toFixed(1)}°C</span>
              </div>
              {idx === vitalsSequence.length - 1 && (
                <div className="text-[10px] font-mono text-[#0A8571] pt-0.5">Latest telemetry</div>
              )}
            </div>
          ))}
        </div>

        {vitalsResult && (
          <div
            className={`rounded-xl border p-4 space-y-3 ${
              vitalsResult.shouldAlertEr
                ? "bg-rose-50 border-rose-200 text-rose-950"
                : "bg-[#F0FDFA] border-[#CCFBF1] text-[#0E1C31]"
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 font-bold text-sm">
                {vitalsResult.shouldAlertEr && <AlertTriangle className="w-4 h-4 text-rose-600" />}
                <span>
                  Deterioration Risk: {vitalsResult.deteriorationRisk}% ({vitalsResult.riskLevel})
                </span>
              </div>
              <div className="flex items-center gap-2">
                <span className="px-2.5 py-0.5 rounded-full bg-white border border-black/10 text-[11px] font-mono font-semibold">
                  NEWS2: {vitalsResult.news2Score}
                </span>
                {vitalsResult.erAlertLogged && (
                  <span className="px-2.5 py-0.5 rounded-full bg-rose-600 text-white text-[11px] font-semibold">
                    ER Auto-Alerted
                  </span>
                )}
              </div>
            </div>

            <div className="grid grid-cols-4 gap-2">
              {vitalsResult.trajectory.map((step) => (
                <div key={step.stepLabel} className="space-y-1">
                  <div className="flex justify-between text-[10px] font-mono">
                    <span>{step.stepLabel}</span>
                    <span>{step.risk}%</span>
                  </div>
                  <div className="w-full h-1.5 bg-black/10 rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full ${step.risk >= 65 ? "bg-rose-600" : "bg-[#0A8571]"}`}
                      style={{ width: `${step.risk}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>

            <ul className="text-xs space-y-1 list-disc list-inside opacity-90">
              {vitalsResult.primaryDrivers.map((d, i) => (
                <li key={i}>{d}</li>
              ))}
            </ul>
            <p className="text-xs font-semibold border-t border-black/10 pt-2">
              {vitalsResult.recommendation}
            </p>
          </div>
        )}
      </div>

      {/* Break-Glass Emergency EHR & Blood Bank Coordination */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="surface-card p-6 rounded-2xl space-y-4">
          <div className="border-b border-[#E5E7EB] pb-3">
            <h3 className="text-sm font-bold text-[#0E1C31] flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 text-rose-600" />
              <span>Break-Glass Emergency Patient Summary</span>
            </h3>
            <p className="text-xs text-[#6B7280] mt-0.5">
              View allergies, blood group, and emergency contacts during trauma transit. Every access is logged to <code className="font-mono">audit_logs</code> for review.
            </p>
          </div>
          <form onSubmit={runBreakGlassLookup} className="flex gap-2 text-xs">
            <input
              type="text"
              placeholder="Patient UID (leave blank for current)"
              value={breakGlassUid}
              onChange={(e) => setBreakGlassUid(e.target.value)}
              className="flex-1 px-3 py-2 rounded-xl border border-[#E5E7EB] bg-[#FAF9F6]"
            />
            <button
              type="submit"
              className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-semibold cursor-pointer"
            >
              Break-Glass Access
            </button>
          </form>
          {breakGlassProfile && (
            <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-xs space-y-1">
              <div className="font-bold text-rose-950">
                {breakGlassProfile.fullName} · {breakGlassProfile.uhid} ({breakGlassProfile.bloodGroup || "Blood Group N/A"})
              </div>
              <p className="text-rose-900">
                <strong>Allergies:</strong>{" "}
                {breakGlassProfile.allergies?.length ? breakGlassProfile.allergies.join(", ") : "None recorded"}
              </p>
              <p className="text-rose-900">
                <strong>Emergency Contact:</strong> {breakGlassProfile.emergencyContactPhone || breakGlassProfile.phone}
              </p>
            </div>
          )}
        </div>

        <div className="surface-card p-6 rounded-2xl space-y-4">
          <div className="flex items-center justify-between gap-2 border-b border-[#E5E7EB] pb-3">
            <div>
              <h3 className="text-sm font-bold text-[#0E1C31] flex items-center gap-2">
                <Droplets className="w-4 h-4 text-rose-600" />
                <span>Verified Blood Bank Coordination</span>
              </h3>
              <p className="text-xs text-[#6B7280] mt-0.5">
                Enquire directly with verified blood banks (unverified responses are never marked confirmed).
              </p>
            </div>
            <select
              value={bloodGroupFilter}
              onChange={(e) => setBloodGroupFilter(e.target.value)}
              className="px-3 py-1.5 rounded-xl border border-[#E5E7EB] bg-white text-xs font-bold"
            >
              {["O+", "O-", "A+", "A-", "B+", "B-", "AB+", "AB-"].map((g) => (
                <option key={g} value={g}>
                  {g}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-2 text-xs">
            {BLOOD_BANKS.filter((b) => b.groups.includes(bloodGroupFilter)).map((bb) => {
              const requested = bloodEnquiries.includes(bb.id);
              return (
                <div key={bb.id} className="p-3 rounded-xl border border-[#E5E7EB] bg-[#FAF9F6] flex items-center justify-between gap-2">
                  <div>
                    <span className="font-bold text-[#0E1C31]">{bb.name}</span>
                    <span className="text-[#6B7280] block text-[11px]">
                      {bb.city} · {bb.phone}
                    </span>
                  </div>
                  <button
                    type="button"
                    disabled={requested}
                    onClick={async () => {
                      setBloodEnquiries((p) => [...p, bb.id]);
                      await addDoc(collection(db, "logs"), {
                        type: "transit",
                        message: `Blood availability enquiry (${bloodGroupFilter}) sent to ${bb.name} — awaiting bank confirmation.`,
                        timestamp: new Date().toISOString(),
                      }).catch(() => null);
                      showToast(`Enquiry logged with ${bb.name} (pending bank confirmation).`, "info");
                    }}
                    className={`px-3 py-1.5 rounded-lg font-semibold cursor-pointer ${
                      requested
                        ? "bg-amber-50 text-amber-800 border border-amber-200"
                        : "bg-[#0E1C31] text-white"
                    }`}
                  >
                    {requested ? "Enquiry Pending" : `Enquire ${bloodGroupFilter}`}
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </motion.section>
  );
}
