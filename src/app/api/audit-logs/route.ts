import { NextResponse } from "next/server";
import { adminDb, requireUser } from "@/lib/server";
import type { AuditLogEntry, WorkflowInstance } from "@/lib/db";

export async function GET(request: Request) {
  const user = await requireUser(request, { roles: ["admin", "super_admin"] });
  if (user instanceof NextResponse) return user;

  try {
    const db = adminDb();
    const [auditSnap, wfSnap] = await Promise.all([
      db.collection("audit_logs").limit(50).get(),
      db.collection("workflow_instances").limit(30).get(),
    ]);

    const auditLogs = auditSnap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<AuditLogEntry, "id">) }))
      .sort((a, b) => b.timestamp.localeCompare(a.timestamp));

    const workflows = wfSnap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<WorkflowInstance, "id">) }))
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

    return NextResponse.json({ auditLogs, workflows });
  } catch (err) {
    console.error("Failed to fetch audit/workflow logs:", err);
    return NextResponse.json({ error: "Could not load audit logs." }, { status: 500 });
  }
}
