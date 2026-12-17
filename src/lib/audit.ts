import { adminDb } from "@/lib/server";
import type { AuditLogEntry } from "@/lib/db";

/**
 * Writes an immutable audit log entry to Firestore `audit_logs`.
 * Never stores secrets, tokens, or raw credentials.
 */
export async function writeAuditLog(
  entry: Omit<AuditLogEntry, "id" | "timestamp">
): Promise<string | null> {
  try {
    const db = adminDb();
    const ref = db.collection("audit_logs").doc();
    const payload: AuditLogEntry = {
      id: ref.id,
      actorUid: entry.actorUid,
      actorRole: entry.actorRole,
      action: entry.action,
      resourceType: entry.resourceType,
      resourceId: entry.resourceId,
      ...(entry.patientUid ? { patientUid: entry.patientUid } : {}),
      outcome: entry.outcome,
      ...(entry.details ? { details: entry.details.slice(0, 500) } : {}),
      timestamp: new Date().toISOString(),
    };
    await ref.set(payload);
    return ref.id;
  } catch (err) {
    console.warn("Audit log write skipped:", err);
    return null;
  }
}
