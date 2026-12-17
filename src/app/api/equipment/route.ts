import { NextResponse } from "next/server";
import { adminDb, requireUser } from "@/lib/server";
import { writeAuditLog } from "@/lib/audit";

export interface EquipmentRecord {
  id: string;
  name: string;
  ward: string;
  serialNo: string;
  status: "available" | "in_use" | "maintenance" | "breakdown";
  nextCalibrationDate: string; // YYYY-MM-DD
  updatedAt: string;
}

export async function GET(request: Request) {
  const user = await requireUser(request, {
    roles: ["nurse", "doctor", "admin", "emergency_staff", "super_admin"],
  });
  if (user instanceof NextResponse) return user;

  try {
    const snap = await adminDb().collection("equipment").limit(60).get();
    const todayMs = Date.now();
    const fourteenDaysMs = 14 * 86400 * 1000;

    const equipment = snap.docs
      .map((d) => {
        const rec = { id: d.id, ...(d.data() as Omit<EquipmentRecord, "id">) };
        const calMs = Date.parse(rec.nextCalibrationDate);
        const isCalibrationDue = !Number.isNaN(calMs) && calMs - todayMs <= fourteenDaysMs;
        return { ...rec, isCalibrationDue };
      })
      .sort((a, b) => a.name.localeCompare(b.name));

    return NextResponse.json({ equipment });
  } catch (err) {
    console.error("Failed to fetch equipment:", err);
    return NextResponse.json({ error: "Could not load equipment inventory." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const user = await requireUser(request, {
    roles: ["nurse", "doctor", "admin", "emergency_staff", "super_admin"],
  });
  if (user instanceof NextResponse) return user;

  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body || typeof body.action !== "string") {
    return NextResponse.json({ error: "Invalid action." }, { status: 400 });
  }

  const db = adminDb();
  const now = new Date().toISOString();

  try {
    if (body.action === "add_equipment") {
      const name = String(body.name || "").trim();
      const ward = String(body.ward || "ICU Ward A").trim();
      const serialNo = String(body.serialNo || `EQ-${Math.floor(1000 + Math.random() * 9000)}`).trim();
      const nextCalibrationDate = String(
        body.nextCalibrationDate || new Date(Date.now() + 90 * 86400000).toISOString().slice(0, 10)
      ).trim();

      if (!name) {
        return NextResponse.json({ error: "Equipment name is required." }, { status: 400 });
      }

      const ref = db.collection("equipment").doc();
      const item: EquipmentRecord = {
        id: ref.id,
        name,
        ward,
        serialNo,
        status: "available",
        nextCalibrationDate,
        updatedAt: now,
      };
      await ref.set(item);

      await writeAuditLog({
        actorUid: user.uid,
        actorRole: user.role,
        action: "add_equipment",
        resourceType: "equipment",
        resourceId: ref.id,
        outcome: "allowed",
      });

      return NextResponse.json({ success: true, item });
    }

    if (body.action === "update_status") {
      const id = String(body.id || "");
      const status = String(body.status || "available") as EquipmentRecord["status"];
      const ref = db.collection("equipment").doc(id);
      const snap = await ref.get();
      if (!snap.exists) return NextResponse.json({ error: "Equipment not found." }, { status: 404 });
      const eq = snap.data() as EquipmentRecord;

      const updates: Partial<EquipmentRecord> = { status, updatedAt: now };
      if (body.calibrated) {
        updates.nextCalibrationDate = new Date(Date.now() + 180 * 86400000).toISOString().slice(0, 10);
        updates.status = "available";
      }

      await ref.update(updates);

      if (status === "breakdown") {
        await db.collection("notifications").add({
          type: "equipment_breakdown",
          alertMessage: `EQUIPMENT BREAKDOWN (${eq.ward}): ${eq.name} (${eq.serialNo}) reported out of service.`,
          timestamp: now,
        }).catch(() => null);
      }

      return NextResponse.json({ success: true });
    }

    return NextResponse.json({ error: "Unsupported action." }, { status: 400 });
  } catch (err) {
    console.error("Equipment operation failed:", err);
    return NextResponse.json({ error: "Equipment operation failed." }, { status: 500 });
  }
}
