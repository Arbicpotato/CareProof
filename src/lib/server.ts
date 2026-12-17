import { cert, getApps, initializeApp, applicationDefault } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";
import { NextResponse } from "next/server";
import type { UserRole } from "@/lib/db";

function app() {
  const json = process.env.FIREBASE_SERVICE_ACCOUNT;
  return getApps()[0] ?? initializeApp({ credential: json ? cert(JSON.parse(json)) : applicationDefault() });
}
export const adminDb = () => getFirestore(app());

export const CLINICAL_STAFF_ROLES: UserRole[] = [
  "admin",
  "doctor",
  "nurse",
  "receptionist",
  "lab_staff",
  "pharmacist",
  "billing_staff",
  "emergency_staff",
  "super_admin",
];

export const isStaff = (role?: unknown) =>
  typeof role === "string" && CLINICAL_STAFF_ROLES.includes(role as UserRole);

/** Returns the signed-in user (with resolved role), or an error response to return as is. */
export async function requireUser(
  request: Request,
  options: { staff?: boolean; roles?: UserRole[] } = {}
) {
  const { staff = false, roles } = options;
  const token = request.headers.get("authorization")?.replace(/^Bearer /, "");
  try {
    if (!token) throw new Error("no token");
    const user = await getAuth(app()).verifyIdToken(token);
    let resolvedRole = typeof user.role === "string" ? user.role : undefined;

    if (!resolvedRole) {
      const userSnap = await adminDb().collection("users").doc(user.uid).get();
      const docRole = userSnap.data()?.role;
      resolvedRole = typeof docRole === "string" ? docRole : "patient";
    }

    if (roles && roles.length > 0 && !roles.includes(resolvedRole as UserRole)) {
      return NextResponse.json(
        { error: `Access denied. Required role: ${roles.join(", ")}.` },
        { status: 403 }
      );
    }

    if (staff && !isStaff(resolvedRole)) {
      return NextResponse.json({ error: "Hospital or admin access required." }, { status: 403 });
    }
    return { ...user, role: resolvedRole as UserRole };
  } catch {
    return NextResponse.json({ error: "Please sign in again." }, { status: 401 });
  }
}
