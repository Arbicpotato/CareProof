import { NextResponse } from "next/server";
import { adminDb, requireUser } from "@/lib/server";
import { writeAuditLog } from "@/lib/audit";

export interface PatientFeedbackRecord {
  id: string;
  userUid: string;
  patientEmail: string;
  subject: string;
  message: string;
  rating: number;
  category: "Billing" | "Wait Time" | "Clinical Care" | "Staff & Hygiene";
  severity: "normal" | "escalated_clinical_review";
  status: "open" | "investigating" | "resolved";
  createdAt: string;
  updatedAt: string;
}

function classifyFeedback(text: string): {
  category: PatientFeedbackRecord["category"];
  severity: PatientFeedbackRecord["severity"];
} {
  const lower = text.toLowerCase();
  const isClinicalEscalation =
    /wrong dose|negligence|severe pain|bleeding|infection|allergy|misdiagnos|emergency delay/.test(lower);
  const category: PatientFeedbackRecord["category"] = /bill|charge|invoice|overcharg|refund|insurance/.test(lower)
    ? "Billing"
    : /wait|queue|delay|token|late|hour/.test(lower)
    ? "Wait Time"
    : /doctor|nurse|medicine|prescription|lab|diagnosis|pain|treatment/.test(lower)
    ? "Clinical Care"
    : "Staff & Hygiene";

  return {
    category,
    severity: isClinicalEscalation ? "escalated_clinical_review" : "normal",
  };
}

export async function GET(request: Request) {
  const user = await requireUser(request);
  if (user instanceof NextResponse) return user;

  try {
    const db = adminDb();
    const isAdmin = ["admin", "super_admin", "doctor"].includes(user.role);
    const snap = isAdmin
      ? await db.collection("patient_feedback").limit(60).get()
      : await db.collection("patient_feedback").where("userUid", "==", user.uid).get();

    const items = snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<PatientFeedbackRecord, "id">) }))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

    return NextResponse.json({ items });
  } catch (err) {
    console.error("Failed to fetch feedback:", err);
    return NextResponse.json({ error: "Could not load feedback." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const user = await requireUser(request);
  if (user instanceof NextResponse) return user;

  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body || typeof body.action !== "string") {
    return NextResponse.json({ error: "Invalid action." }, { status: 400 });
  }

  const db = adminDb();
  const now = new Date().toISOString();

  try {
    if (body.action === "submit") {
      const subject = String(body.subject || "").trim();
      const message = String(body.message || "").trim();
      const rating = Math.min(5, Math.max(1, Number(body.rating || 4)));

      if (!subject || !message) {
        return NextResponse.json({ error: "subject and message are required." }, { status: 400 });
      }

      const { category, severity } = classifyFeedback(`${subject} ${message}`);
      const ref = db.collection("patient_feedback").doc();
      const record: PatientFeedbackRecord = {
        id: ref.id,
        userUid: user.uid,
        patientEmail: user.email || "",
        subject,
        message,
        rating,
        category,
        severity,
        status: "open",
        createdAt: now,
        updatedAt: now,
      };
      await ref.set(record);

      if (severity === "escalated_clinical_review") {
        await db.collection("notifications").add({
          type: "clinical_complaint_escalation",
          alertMessage: `ESCALATED COMPLAINT (${category}): "${subject}" — requires mandatory human clinical review.`,
          timestamp: now,
        }).catch(() => null);
      }

      return NextResponse.json({ success: true, item: record });
    }

    if (body.action === "update_status") {
      if (!["admin", "super_admin"].includes(user.role)) {
        return NextResponse.json({ error: "Admin access required." }, { status: 403 });
      }
      const id = String(body.id || "");
      const status = String(body.status || "investigating") as PatientFeedbackRecord["status"];
      const ref = db.collection("patient_feedback").doc(id);
      const snap = await ref.get();
      if (!snap.exists) return NextResponse.json({ error: "Feedback not found." }, { status: 404 });

      await ref.update({ status, updatedAt: now });
      await writeAuditLog({
        actorUid: user.uid,
        actorRole: user.role,
        action: "update_feedback_status",
        resourceType: "patient_feedback",
        resourceId: id,
        outcome: "allowed",
        details: `Status -> ${status}`,
      });

      return NextResponse.json({ success: true });
    }

    return NextResponse.json({ error: "Unsupported action." }, { status: 400 });
  } catch (err) {
    console.error("Feedback operation failed:", err);
    return NextResponse.json({ error: "Feedback operation failed." }, { status: 500 });
  }
}
