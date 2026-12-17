import { NextResponse } from "next/server";
import { adminDb, requireUser } from "@/lib/server";
import { writeAuditLog } from "@/lib/audit";
import { emitWorkflowEvent } from "@/lib/workflow";

export interface LabOrderRecord {
  id: string;
  patientUid: string;
  patientName: string;
  doctorUid: string;
  testName: string;
  department: "Pathology" | "Biochemistry" | "Radiology" | "Microbiology";
  priority: "routine" | "urgent" | "stat";
  sampleBarcode: string;
  status: "ordered" | "collected" | "processing" | "verified_published" | "rejected";
  resultValue?: string;
  unit?: string;
  referenceRange?: string;
  isCritical?: boolean;
  criticalAcknowledgedBy?: string;
  criticalAcknowledgedAt?: string;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

function generateBarcode(): string {
  const yr = new Date().getFullYear();
  const rnd = Math.floor(10000 + Math.random() * 90000);
  return `SMP-${yr}-${rnd}`;
}

export async function GET(request: Request) {
  const user = await requireUser(request);
  if (user instanceof NextResponse) return user;

  try {
    const db = adminDb();
    const isStaffViewer = ["lab_staff", "doctor", "nurse", "admin", "super_admin"].includes(user.role);
    const snap = isStaffViewer
      ? await db.collection("lab_orders").limit(60).get()
      : await db.collection("lab_orders").where("patientUid", "==", user.uid).get();

    const orders = snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<LabOrderRecord, "id">) }))
      .filter((o) => isStaffViewer || o.status === "verified_published")
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

    return NextResponse.json({ orders });
  } catch (err) {
    console.error("Failed to fetch lab orders:", err);
    return NextResponse.json({ error: "Could not load lab orders." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const user = await requireUser(request, {
    roles: ["doctor", "lab_staff", "nurse", "admin", "super_admin"],
  });
  if (user instanceof NextResponse) return user;

  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body || typeof body.action !== "string") {
    return NextResponse.json({ error: "Invalid action." }, { status: 400 });
  }

  const db = adminDb();
  const now = new Date().toISOString();

  try {
    if (body.action === "create_order") {
      const testName = String(body.testName || "").trim();
      const patientName = String(body.patientName || "Patient").trim();
      const patientUid = String(body.patientUid || user.uid).trim();
      const department = (String(body.department || "Pathology") as LabOrderRecord["department"]);
      const priority = (String(body.priority || "routine") as LabOrderRecord["priority"]);

      if (!testName) {
        return NextResponse.json({ error: "testName is required." }, { status: 400 });
      }

      const ref = db.collection("lab_orders").doc();
      const order: LabOrderRecord = {
        id: ref.id,
        patientUid,
        patientName,
        doctorUid: user.uid,
        testName,
        department,
        priority,
        sampleBarcode: generateBarcode(),
        status: "ordered",
        createdAt: now,
        updatedAt: now,
      };
      await ref.set(order);

      await writeAuditLog({
        actorUid: user.uid,
        actorRole: user.role,
        action: "create_lab_order",
        resourceType: "lab_orders",
        resourceId: ref.id,
        patientUid,
        outcome: "allowed",
      });

      return NextResponse.json({ success: true, order });
    }

    if (body.action === "collect_sample") {
      const id = String(body.id || "");
      const ref = db.collection("lab_orders").doc(id);
      const snap = await ref.get();
      if (!snap.exists) {
        return NextResponse.json({ error: "Lab order not found." }, { status: 404 });
      }
      await ref.update({ status: "collected", updatedAt: now });
      return NextResponse.json({ success: true });
    }

    if (body.action === "publish_result") {
      const id = String(body.id || "");
      const resultValue = String(body.resultValue || "").trim();
      const unit = String(body.unit || "").trim();
      const referenceRange = String(body.referenceRange || "").trim();
      const isCritical = Boolean(body.isCritical);
      const notes = String(body.notes || "").trim();

      if (!resultValue) {
        return NextResponse.json({ error: "resultValue is required." }, { status: 400 });
      }

      const ref = db.collection("lab_orders").doc(id);
      const snap = await ref.get();
      if (!snap.exists) {
        return NextResponse.json({ error: "Lab order not found." }, { status: 404 });
      }
      const order = snap.data() as LabOrderRecord;

      await ref.update({
        status: "verified_published",
        resultValue,
        unit,
        referenceRange,
        isCritical,
        notes,
        updatedAt: now,
      });

      // Sync verified report to patient Health Passport (`health_reports`)
      await emitWorkflowEvent({
        eventType: "lab_result_published",
        idempotencyKey: `lab_pub_${id}`,
        payload: { orderId: id, patientUid: order.patientUid, testName: order.testName, isCritical },
        handler: async () => {
          await db.collection("health_reports").add({
            userUid: order.patientUid,
            hospitalName: "MediFlow Central Lab",
            testType: order.testName,
            reportDate: now.slice(0, 10),
            summary: `Result: ${resultValue} ${unit}${referenceRange ? ` (Ref: ${referenceRange})` : ""}${isCritical ? " [CRITICAL VALUE]" : ""}`,
            createdAt: now,
          });
          if (isCritical) {
            await db.collection("notifications").add({
              type: "critical_lab_result",
              patientName: order.patientName,
              alertMessage: `CRITICAL LAB VALUE: ${order.testName} = ${resultValue} ${unit} for ${order.patientName} (${order.sampleBarcode}). Immediate clinician acknowledgement required.`,
              timestamp: now,
            });
          }
        },
      });

      await writeAuditLog({
        actorUid: user.uid,
        actorRole: user.role,
        action: "publish_lab_result",
        resourceType: "lab_orders",
        resourceId: id,
        patientUid: order.patientUid,
        outcome: "allowed",
        details: isCritical ? "Critical value flagged" : undefined,
      });

      return NextResponse.json({ success: true });
    }

    if (body.action === "acknowledge_critical") {
      const id = String(body.id || "");
      const ref = db.collection("lab_orders").doc(id);
      const snap = await ref.get();
      if (!snap.exists) {
        return NextResponse.json({ error: "Lab order not found." }, { status: 404 });
      }
      await ref.update({
        criticalAcknowledgedBy: user.email || user.uid,
        criticalAcknowledgedAt: now,
        updatedAt: now,
      });
      return NextResponse.json({ success: true });
    }

    return NextResponse.json({ error: "Unsupported action." }, { status: 400 });
  } catch (err) {
    console.error("Lab operation failed:", err);
    return NextResponse.json({ error: "Lab operation failed." }, { status: 500 });
  }
}
