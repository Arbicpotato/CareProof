import { NextResponse } from "next/server";
import { adminDb, requireUser } from "@/lib/server";
import { writeAuditLog } from "@/lib/audit";
import { emitWorkflowEvent } from "@/lib/workflow";

export interface AdmissionRecord {
  id: string;
  patientUid: string;
  patientName: string;
  hospitalName: string;
  ward: string;
  bedCode: string;
  bedState: "occupied" | "cleaning" | "available";
  status: "admitted" | "discharge_requested" | "discharged";
  attendingDoctor: string;
  vitalsLog: { spo2: number; hr: number; bp: string; tempC: number; recordedBy: string; at: string }[];
  marLogs: { medicine: string; dose: string; givenBy: string; at: string }[];
  handoverNotes: string;
  admittedAt: string;
  dischargedAt?: string;
}

export async function GET(request: Request) {
  const user = await requireUser(request, {
    roles: ["nurse", "doctor", "receptionist", "admin", "emergency_staff", "super_admin"],
  });
  if (user instanceof NextResponse) return user;

  try {
    const snap = await adminDb().collection("admissions").limit(50).get();
    const admissions = snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<AdmissionRecord, "id">) }))
      .sort((a, b) => b.admittedAt.localeCompare(a.admittedAt));
    return NextResponse.json({ admissions });
  } catch (err) {
    console.error("Failed to fetch admissions:", err);
    return NextResponse.json({ error: "Could not load ward admissions." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const user = await requireUser(request, {
    roles: ["nurse", "doctor", "receptionist", "admin", "emergency_staff", "super_admin"],
  });
  if (user instanceof NextResponse) return user;

  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body || typeof body.action !== "string") {
    return NextResponse.json({ error: "Invalid action." }, { status: 400 });
  }

  const db = adminDb();
  const now = new Date().toISOString();

  try {
    if (body.action === "admit") {
      const patientName = String(body.patientName || "").trim();
      const patientUid = String(body.patientUid || user.uid).trim();
      const hospitalName = String(body.hospitalName || "MediFlow Central Hospital").trim();
      const ward = String(body.ward || "ICU Ward A").trim();
      const bedCode = String(body.bedCode || `BED-${Math.floor(100 + Math.random() * 900)}`).trim();
      const attendingDoctor = String(body.attendingDoctor || "Attending Physician").trim();

      if (!patientName) {
        return NextResponse.json({ error: "patientName is required." }, { status: 400 });
      }

      const ref = db.collection("admissions").doc();
      const record: AdmissionRecord = {
        id: ref.id,
        patientUid,
        patientName,
        hospitalName,
        ward,
        bedCode,
        bedState: "occupied",
        status: "admitted",
        attendingDoctor,
        vitalsLog: [],
        marLogs: [],
        handoverNotes: String(body.handoverNotes || "Admitted for inpatient monitoring.").trim(),
        admittedAt: now,
      };
      await ref.set(record);

      await writeAuditLog({
        actorUid: user.uid,
        actorRole: user.role,
        action: "admit_patient",
        resourceType: "admissions",
        resourceId: ref.id,
        patientUid,
        outcome: "allowed",
      });

      return NextResponse.json({ success: true, admission: record });
    }

    if (body.action === "record_vitals") {
      const id = String(body.id || "");
      const ref = db.collection("admissions").doc(id);
      const snap = await ref.get();
      if (!snap.exists) return NextResponse.json({ error: "Admission not found." }, { status: 404 });
      const adm = snap.data() as AdmissionRecord;

      const entry = {
        spo2: Number(body.spo2 || 98),
        hr: Number(body.hr || 78),
        bp: String(body.bp || "120/80"),
        tempC: Number(body.tempC || 37.0),
        recordedBy: user.email || user.role,
        at: now,
      };

      await ref.update({
        vitalsLog: [entry, ...(adm.vitalsLog || [])].slice(0, 25),
      });

      if (entry.spo2 < 92 || entry.hr > 125) {
        await db.collection("notifications").add({
          type: "nursing_escalation",
          patientName: adm.patientName,
          alertMessage: `NURSING ESCALATION (${adm.ward} · ${adm.bedCode}): ${adm.patientName} SpO2=${entry.spo2}%, HR=${entry.hr} bpm.`,
          timestamp: now,
        }).catch(() => null);
      }

      return NextResponse.json({ success: true });
    }

    if (body.action === "log_mar") {
      const id = String(body.id || "");
      const medicine = String(body.medicine || "").trim();
      const dose = String(body.dose || "1 dose").trim();
      if (!medicine) return NextResponse.json({ error: "medicine is required." }, { status: 400 });

      const ref = db.collection("admissions").doc(id);
      const snap = await ref.get();
      if (!snap.exists) return NextResponse.json({ error: "Admission not found." }, { status: 404 });
      const adm = snap.data() as AdmissionRecord;

      const marEntry = { medicine, dose, givenBy: user.email || user.role, at: now };
      await ref.update({
        marLogs: [marEntry, ...(adm.marLogs || [])].slice(0, 30),
      });
      return NextResponse.json({ success: true });
    }

    if (body.action === "update_handover") {
      const id = String(body.id || "");
      const handoverNotes = String(body.handoverNotes || "").trim();
      await db.collection("admissions").doc(id).update({ handoverNotes });
      return NextResponse.json({ success: true });
    }

    if (body.action === "discharge") {
      const id = String(body.id || "");
      const ref = db.collection("admissions").doc(id);
      const snap = await ref.get();
      if (!snap.exists) return NextResponse.json({ error: "Admission not found." }, { status: 404 });
      const adm = snap.data() as AdmissionRecord;

      await ref.update({
        status: "discharged",
        bedState: "cleaning",
        dischargedAt: now,
      });

      await emitWorkflowEvent({
        eventType: "patient_discharged",
        idempotencyKey: `discharge_${id}`,
        payload: { admissionId: id, patientUid: adm.patientUid, bedCode: adm.bedCode },
      });

      return NextResponse.json({ success: true });
    }

    if (body.action === "mark_bed_clean") {
      const id = String(body.id || "");
      await db.collection("admissions").doc(id).update({ bedState: "available" });
      return NextResponse.json({ success: true });
    }

    return NextResponse.json({ error: "Unsupported action." }, { status: 400 });
  } catch (err) {
    console.error("Nursing operation failed:", err);
    return NextResponse.json({ error: "Nursing operation failed." }, { status: 500 });
  }
}
