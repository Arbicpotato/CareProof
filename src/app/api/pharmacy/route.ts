import { NextResponse } from "next/server";
import { adminDb, requireUser } from "@/lib/server";
import { writeAuditLog } from "@/lib/audit";
import { emitWorkflowEvent } from "@/lib/workflow";

export interface RxLineItem {
  medicineName: string;
  dosage: string;
  frequency: string;
  scheduledTime: string; // HH:MM
  mealTiming: string;
  durationDays: number;
}

export interface PrescriptionRecord {
  id: string;
  patientUid: string;
  patientName: string;
  doctorUid: string;
  items: RxLineItem[];
  allergyWarnings: string[];
  status: "pending" | "dispensed" | "partial";
  dispensedBy?: string;
  dispensedAt?: string;
  createdAt: string;
}

export interface PharmacyBatchItem {
  id: string;
  medicineName: string;
  batchNo: string;
  expiryDate: string; // YYYY-MM-DD
  quantity: number;
  minStock: number;
  supplier: string;
  updatedAt: string;
}

export async function GET(request: Request) {
  const user = await requireUser(request);
  if (user instanceof NextResponse) return user;

  try {
    const db = adminDb();
    const isStaffViewer = ["pharmacist", "doctor", "nurse", "admin", "super_admin"].includes(user.role);

    const [rxSnap, invSnap] = await Promise.all([
      isStaffViewer
        ? db.collection("prescriptions").limit(50).get()
        : db.collection("prescriptions").where("patientUid", "==", user.uid).get(),
      isStaffViewer ? db.collection("pharmacy_inventory").limit(60).get() : Promise.resolve(null),
    ]);

    const prescriptions = rxSnap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<PrescriptionRecord, "id">) }))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

    const today = new Date();
    const thirtyDaysMs = 30 * 86400 * 1000;
    const inventory = invSnap
      ? invSnap.docs.map((d) => {
          const item = { id: d.id, ...(d.data() as Omit<PharmacyBatchItem, "id">) };
          const expMs = Date.parse(item.expiryDate);
          const isNearExpiry = !Number.isNaN(expMs) && expMs - today.getTime() <= thirtyDaysMs;
          const isLowStock = item.quantity <= item.minStock;
          return { ...item, isNearExpiry, isLowStock };
        })
      : [];

    return NextResponse.json({ prescriptions, inventory });
  } catch (err) {
    console.error("Failed to fetch pharmacy data:", err);
    return NextResponse.json({ error: "Could not load pharmacy data." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const user = await requireUser(request, {
    roles: ["doctor", "pharmacist", "admin", "super_admin"],
  });
  if (user instanceof NextResponse) return user;

  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body || typeof body.action !== "string") {
    return NextResponse.json({ error: "Invalid action." }, { status: 400 });
  }

  const db = adminDb();
  const now = new Date().toISOString();

  try {
    if (body.action === "create_rx") {
      const patientUid = String(body.patientUid || user.uid).trim();
      const patientName = String(body.patientName || "Patient").trim();
      const rawItems = Array.isArray(body.items) ? (body.items as Partial<RxLineItem>[]) : [];

      if (rawItems.length === 0) {
        return NextResponse.json({ error: "At least one medication item is required." }, { status: 400 });
      }

      const items: RxLineItem[] = rawItems.map((it) => ({
        medicineName: String(it.medicineName || "Medication").trim(),
        dosage: String(it.dosage || "1 tablet").trim(),
        frequency: String(it.frequency || "OD").trim(),
        scheduledTime: String(it.scheduledTime || "08:30").trim(),
        mealTiming: String(it.mealTiming || "After Food").trim(),
        durationDays: Math.max(1, Number(it.durationDays || 5)),
      }));

      // Medication safety: check patient allergies in `patients/{uid}`
      const patientSnap = await db.collection("patients").doc(patientUid).get();
      const allergies = ((patientSnap.data()?.allergies as string[] | undefined) || []).map((a) =>
        a.toLowerCase()
      );
      const allergyWarnings: string[] = [];
      for (const item of items) {
        const medLower = item.medicineName.toLowerCase();
        for (const alg of allergies) {
          if (alg && medLower.includes(alg)) {
            allergyWarnings.push(`ALLERGY ALERT: ${item.medicineName} matches recorded allergy "${alg}".`);
          }
        }
      }

      const ref = db.collection("prescriptions").doc();
      const rx: PrescriptionRecord = {
        id: ref.id,
        patientUid,
        patientName,
        doctorUid: user.uid,
        items,
        allergyWarnings,
        status: "pending",
        createdAt: now,
      };
      await ref.set(rx);

      await writeAuditLog({
        actorUid: user.uid,
        actorRole: user.role,
        action: "create_prescription",
        resourceType: "prescriptions",
        resourceId: ref.id,
        patientUid,
        outcome: "allowed",
      });

      return NextResponse.json({ success: true, prescription: rx });
    }

    if (body.action === "dispense_rx") {
      const id = String(body.id || "");
      const ref = db.collection("prescriptions").doc(id);
      const snap = await ref.get();
      if (!snap.exists) {
        return NextResponse.json({ error: "Prescription not found." }, { status: 404 });
      }
      const rx = snap.data() as PrescriptionRecord;
      if (rx.status === "dispensed") {
        return NextResponse.json({ error: "Prescription already dispensed." }, { status: 409 });
      }

      await ref.update({
        status: "dispensed",
        dispensedBy: user.email || user.uid,
        dispensedAt: now,
      });

      // Decrement inventory & auto-populate patient medicine_schedules
      await emitWorkflowEvent({
        eventType: "prescription_dispensed",
        idempotencyKey: `rx_disp_${id}`,
        payload: { prescriptionId: id, patientUid: rx.patientUid },
        handler: async () => {
          for (const item of rx.items) {
            const invSnap = await db
              .collection("pharmacy_inventory")
              .where("medicineName", "==", item.medicineName)
              .limit(1)
              .get();
            if (!invSnap.empty) {
              const invDoc = invSnap.docs[0];
              const curQty = Number(invDoc.data()?.quantity || 0);
              await invDoc.ref.update({
                quantity: Math.max(0, curQty - item.durationDays),
                updatedAt: now,
              });
            }

            await db.collection("medicine_schedules").add({
              userUid: rx.patientUid,
              patientEmail: "",
              medicineName: item.medicineName,
              dosage: item.dosage,
              scheduledTime: /^\d{2}:\d{2}$/.test(item.scheduledTime) ? item.scheduledTime : "08:30",
              mealTiming: item.mealTiming,
              notes: `${item.frequency} · ${item.durationDays} days (Dispensed)`,
              takenToday: false,
              createdAt: now,
            });
          }
        },
      });

      return NextResponse.json({ success: true });
    }

    if (body.action === "add_stock") {
      const medicineName = String(body.medicineName || "").trim();
      const batchNo = String(body.batchNo || "").trim();
      const expiryDate = String(body.expiryDate || "").trim();
      const quantity = Math.max(0, Number(body.quantity || 0));
      const minStock = Math.max(1, Number(body.minStock || 20));
      const supplier = String(body.supplier || "MedSupply India").trim();

      if (!medicineName || !batchNo || !expiryDate) {
        return NextResponse.json(
          { error: "medicineName, batchNo, and expiryDate are required." },
          { status: 400 }
        );
      }

      const ref = db.collection("pharmacy_inventory").doc();
      const batch: PharmacyBatchItem = {
        id: ref.id,
        medicineName,
        batchNo,
        expiryDate,
        quantity,
        minStock,
        supplier,
        updatedAt: now,
      };
      await ref.set(batch);
      return NextResponse.json({ success: true, batch });
    }

    return NextResponse.json({ error: "Unsupported action." }, { status: 400 });
  } catch (err) {
    console.error("Pharmacy operation failed:", err);
    return NextResponse.json({ error: "Pharmacy operation failed." }, { status: 500 });
  }
}
