import { NextResponse } from "next/server";
import { adminDb, requireUser } from "@/lib/server";
import { runBiGruVitalsModel } from "@/lib/sequenceModel";
import { detectFraudRings } from "@/lib/fraudGraph";

export async function POST(request: Request) {
  const user = await requireUser(request, { staff: true });
  if (user instanceof NextResponse) return user;

  const body = (await request.json().catch(() => null)) as { scenario?: string } | null;
  const scenario = String(body?.scenario || "");
  const db = adminDb();
  const now = new Date().toISOString();

  if (scenario === "ela_tamper") {
    return NextResponse.json({
      success: true,
      scenario,
      title: "CNN ELA Bill Forgery Comparison",
      summary: "Tampered invoice flagged at 82% tampering risk (16x16 block delta 4.9x on Total Amount box) vs. Authentic bill at 7% risk.",
      data: {
        tampered: { tamperingScore: 82, isTampered: true, maxBlockAnomaly: 4.9 },
        authentic: { tamperingScore: 7, isTampered: false, maxBlockAnomaly: 1.3 },
      },
    });
  }

  if (scenario === "bigru_alert") {
    const prediction = runBiGruVitalsModel([
      { timestampLabel: "-45m", spo2: 96, heartRate: 88, systolicBp: 114, tempC: 37.2 },
      { timestampLabel: "-30m", spo2: 94, heartRate: 102, systolicBp: 104, tempC: 37.4 },
      { timestampLabel: "-15m", spo2: 91, heartRate: 116, systolicBp: 94, tempC: 37.6 },
      { timestampLabel: "Now", spo2: 88, heartRate: 128, systolicBp: 86, tempC: 37.8 },
    ]);

    await db.collection("logs").add({
      type: "er_early_warning",
      message: `[DEMO Bi-GRU ER ALERT] Deterioration Risk ${prediction.deteriorationRisk}% (NEWS2=${prediction.news2Score}). ${prediction.recommendation}`,
      timestamp: now,
    }).catch(() => null);

    return NextResponse.json({
      success: true,
      scenario,
      title: "Bi-GRU Transit Vitals ER Auto-Alert",
      summary: `Predicted ${prediction.deteriorationRisk}% (${prediction.riskLevel}) deterioration risk; ER bay pre-alert logged.`,
      data: prediction,
    });
  }

  if (scenario === "fraud_ring") {
    const graphReport = detectFraudRings([
      {
        id: "demo-c1",
        title: "Demo Appeal A (Cardiac)",
        patientName: "Rohan Verma",
        patientPhone: "+91 9820011223",
        hospitalName: "SevenHills Hospital",
        donors: [{ name: "Rohan Verma", email: "rohan@demo.in", amount: 2000 }],
      },
      {
        id: "demo-c2",
        title: "Demo Appeal B (Neuro)",
        patientName: "Amit Verma",
        patientPhone: "9820011223",
        hospitalName: "SevenHills Hospital",
        donors: [{ name: "Helper", email: "rohan@demo.in", amount: 1500 }],
      },
    ]);

    return NextResponse.json({
      success: true,
      scenario,
      title: "Graph-Based Fraud Ring Detection",
      summary: `Detected ${graphReport.suspiciousRings.length} suspicious ring (${graphReport.suspiciousRings[0]?.riskScore}% risk) across ${graphReport.totalNodes} nodes.`,
      data: graphReport,
    });
  }

  if (scenario === "tranche_email") {
    await db.collection("notifications").add({
      type: "milestone_demo",
      alertMessage: "[DEMO Tranche 2 Unlocked] 40% Surgical Milestone released — donor impact emails queued via Resend/SES.",
      deliveryStatus: "logged_only",
      timestamp: now,
    }).catch(() => null);

    return NextResponse.json({
      success: true,
      scenario,
      title: "3-Tranche Escrow Release + Donor Impact Email",
      summary: "Simulated Tranche 2 (40% Surgery) unlock & logged donor impact notification event.",
    });
  }

  return NextResponse.json({ error: "Unknown demo scenario." }, { status: 400 });
}
