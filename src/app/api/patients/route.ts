import { NextResponse } from "next/server";
import { adminDb, requireUser } from "@/lib/server";
import { hasActiveConsent } from "@/lib/consent";
import { writeAuditLog } from "@/lib/audit";
import { emitWorkflowEvent } from "@/lib/workflow";
import type { PatientProfile } from "@/lib/db";

function generateUhid(): string {
  const year = new Date().getFullYear();
  const suffix = Math.floor(100000 + Math.random() * 900000);
  return `UHID-${year}-${suffix}`;
}

export async function GET(request: Request) {
  const user = await requireUser(request);
  if (user instanceof NextResponse) return user;

  const { searchParams } = new URL(request.url);
  const targetUid = searchParams.get("patientUid") || user.uid;
  const breakGlass = searchParams.get("breakGlass") === "true";

  try {
    const isEmergencyBreakGlass =
      breakGlass && (user.role === "emergency_staff" || user.role === "doctor" || user.role === "admin");

    const permitted =
      isEmergencyBreakGlass ||
      (await hasActiveConsent({
        patientUid: targetUid,
        actorUid: user.uid,
        actorRole: user.role,
        scope: "records",
      }));

    if (!permitted) {
      await writeAuditLog({
        actorUid: user.uid,
        actorRole: user.role,
        action: "read_patient_profile",
        resourceType: "patients",
        resourceId: targetUid,
        patientUid: targetUid,
        outcome: "denied",
        details: "Missing active consent grant.",
      });
      return NextResponse.json(
        { error: "Patient consent required to view this record." },
        { status: 403 }
      );
    }

    const snap = await adminDb().collection("patients").doc(targetUid).get();
    await writeAuditLog({
      actorUid: user.uid,
      actorRole: user.role,
      action: "read_patient_profile",
      resourceType: "patients",
      resourceId: targetUid,
      patientUid: targetUid,
      outcome: isEmergencyBreakGlass ? "break_glass" : "allowed",
    });

    if (!snap.exists) {
      return NextResponse.json({ profile: null });
    }
    return NextResponse.json({ profile: snap.data() as PatientProfile });
  } catch (err) {
    console.error("Failed to fetch patient profile:", err);
    return NextResponse.json({ error: "Could not load patient profile." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const user = await requireUser(request);
  if (user instanceof NextResponse) return user;

  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const targetUid =
    typeof body.uid === "string" &&
    (user.role === "receptionist" || user.role === "admin" || user.role === "super_admin")
      ? body.uid
      : user.uid;

  const fullName = String(body.fullName || user.email?.split("@")[0] || "Patient").trim();
  const phone = String(body.phone || "").trim();
  const abhaId = body.abhaId ? String(body.abhaId).trim() : undefined;

  if (!fullName || !phone) {
    return NextResponse.json({ error: "fullName and phone are required." }, { status: 400 });
  }

  const db = adminDb();
  const now = new Date().toISOString();

  try {
    // Duplicate patient detection by normalized phone
    const normalizedPhone = phone.replace(/\D/g, "").slice(-10);
    let duplicateWarning: string | undefined;
    if (normalizedPhone.length >= 10) {
      const dupSnap = await db
        .collection("patients")
        .where("phone", "==", phone)
        .limit(2)
        .get();
      const other = dupSnap.docs.find((d) => d.id !== targetUid);
      if (other) {
        duplicateWarning = `Potential duplicate patient found with same phone (UHID: ${(other.data() as PatientProfile).uhid}).`;
      }
    }

    const ref = db.collection("patients").doc(targetUid);
    const existing = await ref.get();
    const existingData = existing.exists ? (existing.data() as PatientProfile) : null;

    const profile: PatientProfile = {
      uid: targetUid,
      uhid: existingData?.uhid || generateUhid(),
      ...(abhaId ? { abhaId } : existingData?.abhaId ? { abhaId: existingData.abhaId } : {}),
      fullName,
      phone,
      email: String(body.email || user.email || existingData?.email || ""),
      ...(body.dateOfBirth ? { dateOfBirth: String(body.dateOfBirth) } : existingData?.dateOfBirth ? { dateOfBirth: existingData.dateOfBirth } : {}),
      ...(body.gender ? { gender: String(body.gender) as PatientProfile["gender"] } : existingData?.gender ? { gender: existingData.gender } : {}),
      ...(body.bloodGroup ? { bloodGroup: String(body.bloodGroup) } : existingData?.bloodGroup ? { bloodGroup: existingData.bloodGroup } : {}),
      allergies: Array.isArray(body.allergies) ? body.allergies.map(String) : existingData?.allergies || [],
      chronicConditions: Array.isArray(body.chronicConditions)
        ? body.chronicConditions.map(String)
        : existingData?.chronicConditions || [],
      ...(body.emergencyContactName ? { emergencyContactName: String(body.emergencyContactName) } : existingData?.emergencyContactName ? { emergencyContactName: existingData.emergencyContactName } : {}),
      ...(body.emergencyContactPhone ? { emergencyContactPhone: String(body.emergencyContactPhone) } : existingData?.emergencyContactPhone ? { emergencyContactPhone: existingData.emergencyContactPhone } : {}),
      caregiverUids: Array.isArray(body.caregiverUids)
        ? body.caregiverUids.map(String)
        : existingData?.caregiverUids || [],
      createdAt: existingData?.createdAt || now,
      updatedAt: now,
    };

    await ref.set(profile, { merge: true });

    await writeAuditLog({
      actorUid: user.uid,
      actorRole: user.role,
      action: existing.exists ? "update_patient_profile" : "register_patient_profile",
      resourceType: "patients",
      resourceId: targetUid,
      patientUid: targetUid,
      outcome: "allowed",
    });

    await emitWorkflowEvent({
      eventType: "patient_registered",
      idempotencyKey: `patient_reg_${targetUid}_${profile.uhid}`,
      payload: { patientUid: targetUid, uhid: profile.uhid },
    });

    return NextResponse.json({ success: true, profile, duplicateWarning });
  } catch (err) {
    console.error("Patient registration failed:", err);
    return NextResponse.json({ error: "Could not save patient profile." }, { status: 500 });
  }
}
