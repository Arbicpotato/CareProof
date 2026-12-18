import { NextResponse } from "next/server";
import { GoogleGenerativeAI } from "@google/generative-ai";
import { adminDb, requireUser } from "@/lib/server";
import { writeAuditLog } from "@/lib/audit";
import { retrieveGuidelines } from "@/lib/rag";

async function gatherOpsSnapshot() {
  const db = adminDb();
  const [bedsSnap, queuesSnap, invSnap, claimsSnap, eqSnap] = await Promise.all([
    db.collection("hospital_bed_inventory").get(),
    db.collection("doctor_queues").get(),
    db.collection("pharmacy_inventory").get(),
    db.collection("insurance_claims").get(),
    db.collection("equipment").get(),
  ]);

  let totalBeds = 0;
  let availableBeds = 0;
  bedsSnap.docs.forEach((d) => {
    const data = d.data() as { icuBedsAvailable?: number; normalBedsAvailable?: number };
    const avail = Number(data.icuBedsAvailable ?? 0) + Number(data.normalBedsAvailable ?? 0);
    availableBeds += avail;
    totalBeds += Math.max(avail, 25);
  });
  const bedOccupancyPct = totalBeds > 0 ? Math.round(((totalBeds - availableBeds) / totalBeds) * 100) : 0;

  let waitSum = 0;
  let waitCount = 0;
  queuesSnap.docs.forEach((d) => {
    const q = d.data() as { currentServingToken?: number; lastIssuedToken?: number; ewmaConsultMinutes?: number };
    const ahead = Math.max(0, Number(q.lastIssuedToken ?? 1) - Number(q.currentServingToken ?? 1));
    waitSum += ahead * Number(q.ewmaConsultMinutes ?? 10);
    waitCount++;
  });
  const avgOpdWaitMinutes = waitCount > 0 ? Math.round(waitSum / waitCount) : 10;

  let lowStockCount = 0;
  let nearExpiryCount = 0;
  const nowMs = Date.now();
  invSnap.docs.forEach((d) => {
    const b = d.data() as { quantity?: number; minStock?: number; expiryDate?: string };
    if (Number(b.quantity ?? 0) <= Number(b.minStock ?? 20)) lowStockCount++;
    const expMs = Date.parse(b.expiryDate || "");
    if (!Number.isNaN(expMs) && expMs - nowMs <= 30 * 86400000) nearExpiryCount++;
  });

  const pendingClaimsCount = claimsSnap.docs.filter((d) => {
    const st = d.data()?.status;
    return st === "draft" || st === "submitted";
  }).length;

  const equipmentFaultsCount = eqSnap.docs.filter((d) => d.data()?.status === "breakdown").length;

  return {
    availableBeds,
    bedOccupancyPct,
    avgOpdWaitMinutes,
    lowStockCount,
    nearExpiryCount,
    pendingClaimsCount,
    equipmentFaultsCount,
  };
}

export async function GET(request: Request) {
  const user = await requireUser(request, {
    roles: ["admin", "doctor", "receptionist", "billing_staff", "super_admin"],
  });
  if (user instanceof NextResponse) return user;

  try {
    const metrics = await gatherOpsSnapshot();
    return NextResponse.json({ success: true, metrics });
  } catch (err) {
    console.error("Failed to compute operational analytics:", err);
    return NextResponse.json({ error: "Could not load operational analytics." }, { status: 500 });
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
    if (body.action === "submit_feedback") {
      const modelType = String(body.modelType || "rag").trim();
      const originalOutput = String(body.originalOutput || "").trim();
      const correctedOutput = String(body.correctedOutput || "").trim();
      const notes = String(body.notes || "").trim();

      if (!originalOutput || !correctedOutput) {
        return NextResponse.json(
          { error: "originalOutput and correctedOutput are required." },
          { status: 400 }
        );
      }

      const ref = db.collection("ai_feedback").doc();
      await ref.set({
        id: ref.id,
        actorUid: user.uid,
        actorRole: user.role,
        modelType,
        originalOutput: originalOutput.slice(0, 1000),
        correctedOutput: correctedOutput.slice(0, 1000),
        notes: notes.slice(0, 400),
        createdAt: now,
      });

      return NextResponse.json({ success: true, feedbackId: ref.id });
    }

    if (body.action === "ask") {
      const assistantType = String(body.assistantType || "patient") as "patient" | "doctor" | "admin";
      const question = String(body.question || "").trim();
      if (!question) {
        return NextResponse.json({ error: "question is required." }, { status: 400 });
      }

      if (assistantType === "admin" && !["admin", "super_admin"].includes(user.role)) {
        await writeAuditLog({
          actorUid: user.uid,
          actorRole: user.role,
          action: "ai_admin_assistant",
          resourceType: "ai_orchestrate",
          resourceId: "admin",
          outcome: "denied",
        });
        return NextResponse.json({ error: "Admin role required for Operations Assistant." }, { status: 403 });
      }

      if (assistantType === "doctor" && !["doctor", "nurse", "admin", "super_admin"].includes(user.role)) {
        return NextResponse.json({ error: "Clinician role required for Clinical Assistant." }, { status: 403 });
      }

      let contextBlob = "";
      let dataSources: string[] = [];
      let fallbackAnswer = "";

      if (assistantType === "admin") {
        const ops = await gatherOpsSnapshot();
        dataSources = ["hospital_bed_inventory", "doctor_queues", "pharmacy_inventory", "insurance_claims", "equipment"];
        contextBlob = JSON.stringify(ops);
        fallbackAnswer = `Live Hospital Snapshot: ${ops.availableBeds} beds available (${ops.bedOccupancyPct}% occupancy), avg OPD wait ~${ops.avgOpdWaitMinutes} mins, ${ops.lowStockCount} low-stock & ${ops.nearExpiryCount} near-expiry pharmacy batches, ${ops.pendingClaimsCount} pending insurance claims, and ${ops.equipmentFaultsCount} equipment breakdown(s).`;
      } else if (assistantType === "doctor") {
        const guides = await retrieveGuidelines(question, question);
        dataSources = guides.map((g) => `${g.guideline.disease} (${g.guideline.icdCode})`);
        contextBlob = guides
          .map((g) => `${g.guideline.disease} (${g.guideline.icdCode}): ${g.guideline.guidelineText}`)
          .join("\n");
        fallbackAnswer = guides[0]
          ? `Protocol Reference [${guides[0].guideline.icdCode} — ${guides[0].guideline.disease}]: ${guides[0].guideline.guidelineText} (Advisory only; clinician review required.)`
          : "No matching institutional protocol found; verify against clinical guidelines.";
      } else {
        const [repSnap, medSnap] = await Promise.all([
          db.collection("health_reports").where("userUid", "==", user.uid).get(),
          db.collection("medicine_schedules").where("userUid", "==", user.uid).get(),
        ]);
        dataSources = ["health_reports (own)", "medicine_schedules (own)"];
        contextBlob = `Reports: ${repSnap.size}, Active Medicines: ${medSnap.size}`;
        fallbackAnswer = `Administrative Summary: You have ${repSnap.size} saved diagnostic report(s) and ${medSnap.size} medicine schedule(s). For medical advice, please consult your attending physician.`;
      }

      let answer = fallbackAnswer;
      const apiKey = process.env.GEMINI_API_KEY?.trim();
      if (apiKey && apiKey !== "mock-key") {
        try {
          const genAI = new GoogleGenerativeAI(apiKey);
          const model = genAI.getGenerativeModel({ model: "gemini-3.5-flash-lite" });
          const res = await model.generateContent(`
            You are the MediFlow ${assistantType.toUpperCase()} Assistant.
            Answer strictly using the grounded context below. Never invent data or issue autonomous medical diagnoses.
            CONTEXT (${dataSources.join(", ")}): ${contextBlob}
            QUESTION: "${question}"
            Provide a concise 2-3 sentence answer citing the data sources.
          `);
          const text = res.response.text().trim();
          if (text) answer = text;
        } catch {
          // Keep grounded fallback
        }
      }

      await writeAuditLog({
        actorUid: user.uid,
        actorRole: user.role,
        action: `ai_${assistantType}_assistant`,
        resourceType: "ai_orchestrate",
        resourceId: assistantType,
        outcome: "allowed",
      });

      return NextResponse.json({
        success: true,
        assistantType,
        answer,
        dataSources,
        timestamp: now,
      });
    }

    return NextResponse.json({ error: "Unsupported action." }, { status: 400 });
  } catch (err) {
    console.error("AI orchestrator error:", err);
    return NextResponse.json({ error: "AI orchestrator failed." }, { status: 500 });
  }
}
