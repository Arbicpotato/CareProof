"use client";

import { useState, useEffect } from "react";
import { collection, onSnapshot, query, orderBy, where, limit } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { Donor, ActivityLog, MedicalReceipt, HospitalNode, CSRPool } from "@/lib/db";
import { Ambulance, AuditedCampaign, DashboardUser, NotificationItem } from "./types";

/** Subscribes to shared Firestore collections for the authenticated dashboard user. */
export function useDashboardData(user: DashboardUser | null) {
  const [campaigns, setCampaigns] = useState<AuditedCampaign[]>([]);
  const [donors, setDonors] = useState<Donor[]>([]);
  const [logs, setLogs] = useState<ActivityLog[]>([]);
  const [receipts, setReceipts] = useState<MedicalReceipt[]>([]);
  const [csrPools, setCsrPools] = useState<CSRPool[]>([]);
  const [ambulances, setAmbulances] = useState<Ambulance[]>([]);
  const [hospitals, setHospitals] = useState<HospitalNode[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);

  useEffect(() => {
    if (!user) return;

    const unsubCampaigns = onSnapshot(
      query(collection(db, "campaigns"), orderBy("createdAt", "desc"), limit(50)),
      (snap) => setCampaigns(snap.docs.map((d) => ({ id: d.id, ...d.data() } as AuditedCampaign))),
      () => setCampaigns([])
    );

    const unsubDonors = onSnapshot(
      query(collection(db, "donors"), orderBy("timestamp", "desc"), limit(100)),
      (snap) => setDonors(snap.docs.map((d) => ({ id: d.id, ...d.data() } as Donor))),
      () => setDonors([])
    );

    const unsubLogs = onSnapshot(
      query(collection(db, "logs"), orderBy("timestamp", "desc"), limit(50)),
      (snap) => setLogs(snap.docs.map((d) => ({ id: d.id, ...d.data() } as ActivityLog))),
      () => setLogs([])
    );

    const unsubAmbulances = onSnapshot(
      collection(db, "ambulances"),
      (snap) => setAmbulances(snap.docs.map((d) => ({ id: d.id, ...d.data() } as Ambulance))),
      () => setAmbulances([])
    );

    const unsubHospitals = onSnapshot(
      collection(db, "hospitals"),
      (snap) => setHospitals(snap.docs.map((d) => ({ id: d.id, ...d.data() } as HospitalNode))),
      () => setHospitals([])
    );

    const unsubReceipts = onSnapshot(
      user.staff
        ? query(collection(db, "receipts"), orderBy("timestamp", "desc"), limit(50))
        : query(collection(db, "receipts"), where("donorUid", "==", user.uid)),
      (snap) => {
        const list = snap.docs.map((d) => ({ id: d.id, ...d.data() } as MedicalReceipt));
        setReceipts(list.sort((a, b) => b.timestamp.localeCompare(a.timestamp)));
      },
      () => setReceipts([])
    );

    const unsubNotifications = user.staff
      ? onSnapshot(
          query(collection(db, "notifications"), orderBy("timestamp", "desc"), limit(25)),
          (snap) =>
            setNotifications(
              snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<NotificationItem, "id">) }))
            ),
          () => setNotifications([])
        )
      : () => {};

    const unsubCsrPools = onSnapshot(
      query(collection(db, "csr_pools"), orderBy("createdAt", "desc")),
      (snap) => setCsrPools(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<CSRPool, "id">) }))),
      () => setCsrPools([])
    );

    return () => {
      unsubCampaigns();
      unsubDonors();
      unsubLogs();
      unsubAmbulances();
      unsubHospitals();
      unsubReceipts();
      unsubNotifications();
      unsubCsrPools();
    };
  }, [user]);

  return { campaigns, donors, logs, receipts, csrPools, ambulances, hospitals, notifications };
}
