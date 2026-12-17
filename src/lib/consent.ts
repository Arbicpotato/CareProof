import { adminDb } from "@/lib/server";
import type { ConsentRecord, UserRole } from "@/lib/db";

export type ConsentScope = ConsentRecord["scope"][number];

/**
 * Checks whether `actorUid` / `actorRole` has an active, non-expired consent grant
 * for `patientUid` covering `scope`. Owners and `super_admin` always pass;
 * caregivers listed in `patients/{uid}.caregiverUids` also pass.
 */
export async function hasActiveConsent(params: {
  patientUid: string;
  actorUid: string;
  actorRole: UserRole;
  scope: ConsentScope;
}): Promise<boolean> {
  const { patientUid, actorUid, actorRole, scope } = params;
  if (patientUid === actorUid || actorRole === "super_admin") return true;

  const db = adminDb();
  const patientSnap = await db.collection("patients").doc(patientUid).get();
  const caregivers = (patientSnap.data()?.caregiverUids as string[] | undefined) || [];
  if (caregivers.includes(actorUid)) return true;

  const nowIso = new Date().toISOString();
  const snap = await db
    .collection("consent_records")
    .where("patientUid", "==", patientUid)
    .where("status", "==", "active")
    .get();

  return snap.docs.some((d) => {
    const rec = d.data() as ConsentRecord;
    if (rec.expiresAt && rec.expiresAt < nowIso) return false;
    const scopeMatch = Array.isArray(rec.scope) && rec.scope.includes(scope);
    if (!scopeMatch) return false;
    if (rec.granteeUid && rec.granteeUid === actorUid) return true;
    return rec.granteeRole === actorRole;
  });
}
