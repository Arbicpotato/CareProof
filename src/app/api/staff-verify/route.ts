import { NextResponse } from "next/server";
import { adminDb, requireUser } from "@/lib/server";
import { writeAuditLog } from "@/lib/audit";
import type { UserProfile } from "@/lib/db";

export async function GET(request: Request) {
  const user = await requireUser(request, { roles: ["admin", "super_admin"] });
  if (user instanceof NextResponse) return user;

  try {
    const snap = await adminDb().collection("users").limit(60).get();
    const staffUsers = snap.docs
      .map((d) => d.data() as UserProfile)
      .filter((u) => u.role && u.role !== "patient")
      .sort((a, b) => Number(a.verified) - Number(b.verified));

    return NextResponse.json({ staffUsers });
  } catch (err) {
    console.error("Failed to fetch staff users:", err);
    return NextResponse.json({ error: "Could not load staff accounts." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const user = await requireUser(request, { roles: ["admin", "super_admin"] });
  if (user instanceof NextResponse) return user;

  const body = (await request.json().catch(() => null)) as { uid?: string; verified?: boolean } | null;
  if (!body?.uid || typeof body.verified !== "boolean") {
    return NextResponse.json({ error: "uid and verified boolean are required." }, { status: 400 });
  }

  try {
    const ref = adminDb().collection("users").doc(body.uid);
    const snap = await ref.get();
    if (!snap.exists) {
      return NextResponse.json({ error: "User not found." }, { status: 404 });
    }
    await ref.update({ verified: body.verified });

    await writeAuditLog({
      actorUid: user.uid,
      actorRole: user.role,
      action: body.verified ? "verify_staff_account" : "revoke_staff_verification",
      resourceType: "users",
      resourceId: body.uid,
      outcome: "allowed",
    });

    return NextResponse.json({ success: true, uid: body.uid, verified: body.verified });
  } catch (err) {
    console.error("Staff verification update failed:", err);
    return NextResponse.json({ error: "Could not update staff verification." }, { status: 500 });
  }
}
