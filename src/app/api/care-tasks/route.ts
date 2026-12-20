import { NextResponse } from "next/server";
import { adminDb, requireUser } from "@/lib/server";
import { writeAuditLog } from "@/lib/audit";

export interface CareTaskRecord {
  id: string;
  kind: "nursing_task" | "referral";
  patientName: string;
  wardOrDepartment: string;
  instruction: string;
  priority: "routine" | "urgent" | "stat";
  assignedBy: string;
  status: "pending" | "completed";
  completedBy?: string;
  completedAt?: string;
  createdAt: string;
}

export async function GET(request: Request) {
  const user = await requireUser(request, {
    roles: ["doctor", "nurse", "admin", "receptionist", "super_admin"],
  });
  if (user instanceof NextResponse) return user;

  try {
    const snap = await adminDb().collection("care_tasks").limit(60).get();
    const tasks = snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<CareTaskRecord, "id">) }))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return NextResponse.json({ tasks });
  } catch (err) {
    console.error("Failed to fetch care tasks:", err);
    return NextResponse.json({ error: "Could not load care tasks." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const user = await requireUser(request, {
    roles: ["doctor", "nurse", "admin", "super_admin"],
  });
  if (user instanceof NextResponse) return user;

  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body || typeof body.action !== "string") {
    return NextResponse.json({ error: "Invalid action." }, { status: 400 });
  }

  const db = adminDb();
  const now = new Date().toISOString();

  try {
    if (body.action === "create") {
      const patientName = String(body.patientName || "Patient").trim();
      const instruction = String(body.instruction || "").trim();
      const wardOrDepartment = String(body.wardOrDepartment || "ICU Ward A").trim();
      const kind = (String(body.kind || "nursing_task") === "referral" ? "referral" : "nursing_task") as CareTaskRecord["kind"];
      const priority = (["routine", "urgent", "stat"].includes(String(body.priority)) ? String(body.priority) : "routine") as CareTaskRecord["priority"];

      if (!instruction) {
        return NextResponse.json({ error: "instruction is required." }, { status: 400 });
      }

      const ref = db.collection("care_tasks").doc();
      const task: CareTaskRecord = {
        id: ref.id,
        kind,
        patientName,
        wardOrDepartment,
        instruction,
        priority,
        assignedBy: user.email || user.role,
        status: "pending",
        createdAt: now,
      };
      await ref.set(task);

      await writeAuditLog({
        actorUid: user.uid,
        actorRole: user.role,
        action: `create_${kind}`,
        resourceType: "care_tasks",
        resourceId: ref.id,
        outcome: "allowed",
      });

      return NextResponse.json({ success: true, task });
    }

    if (body.action === "complete") {
      const id = String(body.id || "");
      const ref = db.collection("care_tasks").doc(id);
      const snap = await ref.get();
      if (!snap.exists) return NextResponse.json({ error: "Task not found." }, { status: 404 });

      await ref.update({
        status: "completed",
        completedBy: user.email || user.role,
        completedAt: now,
      });
      return NextResponse.json({ success: true });
    }

    return NextResponse.json({ error: "Unsupported action." }, { status: 400 });
  } catch (err) {
    console.error("Care task operation failed:", err);
    return NextResponse.json({ error: "Care task operation failed." }, { status: 500 });
  }
}
