import { NextResponse } from "next/server";
import { adminDb, requireUser } from "@/lib/server";
import { runBiGruVitalsModel, type VitalPoint } from "@/lib/sequenceModel";

export async function POST(request: Request) {
  const user = await requireUser(request);
  if (user instanceof NextResponse) return user;

  const body = (await request.json().catch(() => null)) as {
    sequence?: VitalPoint[];
    ambulanceVehicle?: string;
    hospitalId?: string;
    hospitalName?: string;
    patientName?: string;
    autoAlertEr?: boolean;
  } | null;

  if (!body || !Array.isArray(body.sequence) || body.sequence.length === 0) {
    return NextResponse.json(
      { error: "A non-empty vitals sequence array is required." },
      { status: 400 }
    );
  }

  const sanitized: VitalPoint[] = body.sequence.slice(-12).map((p, idx) => ({
    timestampLabel: String(p.timestampLabel || `T-${(body.sequence!.length - 1 - idx) * 15}m`),
    spo2: Number(p.spo2) || 98,
    heartRate: Number(p.heartRate) || 76,
    systolicBp: Number(p.systolicBp) || 120,
    tempC: Number(p.tempC) || 37.0,
  }));

  const prediction = runBiGruVitalsModel(sanitized);
  let erAlertLogged = false;

  if (prediction.shouldAlertEr && body.autoAlertEr !== false) {
    try {
      const db = adminDb();
      const now = new Date().toISOString();
      const ambLabel = body.ambulanceVehicle || "En-Route Unit";
      const hospLabel = body.hospitalName || "Receiving ER";
      const patientLabel = body.patientName || "Transit Patient";

      await db.collection("logs").add({
        type: "er_early_warning",
        message: `[Bi-GRU ER ALERT] ${ambLabel} -> ${hospLabel}: ${prediction.riskLevel} Deterioration Risk (${prediction.deteriorationRisk}%, NEWS2=${prediction.news2Score}) for ${patientLabel}. ${prediction.primaryDrivers[0] || ""}`,
        hospitalId: body.hospitalId || null,
        deteriorationRisk: prediction.deteriorationRisk,
        news2Score: prediction.news2Score,
        timestamp: now,
      });

      await db.collection("notifications").add({
        type: "er_early_warning",
        hospitalName: hospLabel,
        ambulanceVehicle: ambLabel,
        patientName: patientLabel,
        alertMessage: `ER Pre-Alert: ${prediction.deteriorationRisk}% deterioration risk (${prediction.riskLevel}). ${prediction.recommendation}`,
        timestamp: now,
      });

      erAlertLogged = true;
    } catch (err) {
      console.error("Failed to log ER early warning:", err);
    }
  }

  return NextResponse.json({
    success: true,
    ...prediction,
    erAlertLogged,
  });
}
