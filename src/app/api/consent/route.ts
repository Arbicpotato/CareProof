import { NextResponse } from "next/server";
import { adminDb, requireUser } from "@/lib/server";
import { writeAuditLog } from "@/lib/audit";
import type { ConsentRecord, UserRole } from "@/lib/db";

export async function GET(request: Request) {
  const user = await requireUser(request);
  if (user instanceof NextResponse) return user;

  try {
    const db = adminDb();
    const snap = await db
      .collection("consent_records")
      .where("patientUid", "==", user.uid)
      .get();

    const records = snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<ConsentRecord, "id">) }))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

    return NextResponse.json({ records });
  } catch (err) {
    console.error("Failed to fetch consent records:", err);
    return NextResponse.json({ error: "Could not load consent records." }, { status: 500 });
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
    if (body.action === "grant") {
      const granteeRole = String(body.granteeRole || "doctor") as UserRole;
      const granteeName = String(body.granteeName || "Authorized Clinical Team").trim();
      const granteeUid = body.granteeUid ? String(body.granteeUid).trim() : undefined;
      const scope = Array.isArray(body.scope)
        ? (body.scope.map(String) as ConsentRecord["scope"])
        : (["records", "labs", "prescriptions"] as ConsentRecord["scope"]);
      const expiresInHours = Math.min(8760, Math.max(1, Number(body.expiresInHours || 720)));
      const expiresAt = new Date(Date.now() + expiresInHours * 3600 * 1000).toISOString();

      const ref = db.collection("consent_records").doc();
      const record: ConsentRecord = {
        id: ref.id,
        patientUid: user.uid,
        ...(granteeUid ? { granteeUid } : {}),
        granteeRole,
        granteeName,
        scope,
        status: "active",
        expiresAt,
        createdAt: now,
      };
      await ref.set(record);

      await writeAuditLog({
        actorUid: user.uid,
        actorRole: user.role,
        action: "consent_granted",
        resourceType: "consent_records",
        resourceId: ref.id,
        patientUid: user.uid,
        outcome: "allowed",
        details: `Granted ${scope.join(", ")} to ${granteeName} (${granteeRole})`,
      });

      return NextResponse.json({ success: true, record });
    }

    if (body.action === "revoke") {
      const id = String(body.id || "");
      const ref = db.collection("consent_records").doc(id);
      const snap = await ref.get();
      if (!snap.exists || snap.data()?.patientUid !== user.uid) {
        return NextResponse.json({ error: "Consent record not found." }, { status: 404 });
      }
      await ref.update({ status: "revoked", revokedAt: now });

      await writeAuditLog({
        actorUid: user.uid,
        actorRole: user.role,
        action: "consent_revoked",
        resourceType: "consent_records",
        resourceId: id,
        patientUid: user.uid,
        outcome: "allowed",
      });

      return NextResponse.json({ success: true });
    }

    return NextResponse.json({ error: "Unsupported action." }, { status: 400 });
  } catch (err) {
    console.error("Consent operation failed:", err);
    return NextResponse.json({ error: "Consent operation failed." }, { status: 500 });
  }
}
