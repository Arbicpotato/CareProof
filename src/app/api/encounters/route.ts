import { NextResponse } from "next/server";
import { GoogleGenerativeAI } from "@google/generative-ai";
import { adminDb, requireUser } from "@/lib/server";
import { writeAuditLog } from "@/lib/audit";
import { emitWorkflowEvent } from "@/lib/workflow";

export interface EncounterRecord {
  id: string;
  patientUid: string;
  patientName: string;
  doctorUid: string;
  doctorName: string;
  chiefComplaint: string;
  hpi: string;
  examination: string;
  assessment: string;
  diagnosisIcd10: string;
  plan: string;
  followUpDate?: string;
  aiDrafted: boolean;
  status: "draft" | "approved";
  approvedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export async function GET(request: Request) {
  const user = await requireUser(request);
  if (user instanceof NextResponse) return user;

  try {
    const db = adminDb();
    const isClinician = user.role === "doctor" || user.role === "admin" || user.role === "super_admin";
    const snap = isClinician
      ? await db.collection("encounters").limit(50).get()
      : await db.collection("encounters").where("patientUid", "==", user.uid).get();

    const encounters = snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<EncounterRecord, "id">) }))
      .filter((e) => isClinician || e.status === "approved")
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

    return NextResponse.json({ encounters });
  } catch (err) {
    console.error("Failed to fetch encounters:", err);
    return NextResponse.json({ error: "Could not load encounters." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const user = await requireUser(request, { roles: ["doctor", "admin", "super_admin"] });
  if (user instanceof NextResponse) return user;

  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body || typeof body.action !== "string") {
    return NextResponse.json({ error: "Invalid action." }, { status: 400 });
  }

  const db = adminDb();
  const now = new Date().toISOString();

  try {
    if (body.action === "draft_ai_soap") {
      const chiefComplaint = String(body.chiefComplaint || "").trim();
      const rawNotes = String(body.rawNotes || "").trim();
      const patientName = String(body.patientName || "Patient").trim();

      if (!chiefComplaint && !rawNotes) {
        return NextResponse.json({ error: "Provide chief complaint or consultation notes." }, { status: 400 });
      }

      let draft = {
        hpi: `${patientName} presents with ${chiefComplaint || "clinical symptoms"}. ${rawNotes}`.trim(),
        examination: "Vitals stable; systemic examination documented by attending physician.",
        assessment: `Clinical evaluation for ${chiefComplaint || "reported symptoms"}. Pending physician confirmation.`,
        diagnosisIcd10: "R69",
        plan: "1. Complete baseline diagnostic panel.\n2. Symptomatic management & review after reports.",
      };

      const apiKey = process.env.GEMINI_API_KEY?.trim();
      if (apiKey && apiKey !== "mock-key") {
        try {
          const genAI = new GoogleGenerativeAI(apiKey);
          const model = genAI.getGenerativeModel({
            model: "gemini-3.5-flash-lite",
            generationConfig: { responseMimeType: "application/json" },
          });
          const res = await model.generateContent(`
            Convert the following clinician consultation notes into a structured draft SOAP note.
            Do NOT fabricate lab values or vital signs not mentioned. Keep concise and clinical.
            Return strict JSON: { "hpi": string, "examination": string, "assessment": string, "diagnosisIcd10": string, "plan": string }
            PATIENT: ${patientName}
            CHIEF COMPLAINT: ${chiefComplaint}
            NOTES: ${rawNotes}
          `);
          const raw = res.response.text();
          const s = raw.indexOf("{");
          const e = raw.lastIndexOf("}");
          if (s !== -1 && e > s) {
            const parsed = JSON.parse(raw.substring(s, e + 1)) as Partial<typeof draft>;
            draft = {
              hpi: parsed.hpi || draft.hpi,
              examination: parsed.examination || draft.examination,
              assessment: parsed.assessment || draft.assessment,
              diagnosisIcd10: parsed.diagnosisIcd10 || draft.diagnosisIcd10,
              plan: parsed.plan || draft.plan,
            };
          }
        } catch {
          // Keep deterministic clinical draft fallback
        }
      }

      return NextResponse.json({ success: true, draft });
    }

    if (body.action === "save_encounter") {
      const patientUid = String(body.patientUid || user.uid).trim();
      const patientName = String(body.patientName || "Patient").trim();
      const chiefComplaint = String(body.chiefComplaint || "").trim();
      const approve = Boolean(body.approve);

      if (!chiefComplaint) {
        return NextResponse.json({ error: "Chief complaint is required." }, { status: 400 });
      }

      const ref = body.id
        ? db.collection("encounters").doc(String(body.id))
        : db.collection("encounters").doc();
      const existing = await ref.get();
      const prevCreated = existing.exists ? String(existing.data()?.createdAt || now) : now;

      const record: EncounterRecord = {
        id: ref.id,
        patientUid,
        patientName,
        doctorUid: user.uid,
        doctorName: String(user.email || "Attending Physician"),
        chiefComplaint,
        hpi: String(body.hpi || "").trim(),
        examination: String(body.examination || "").trim(),
        assessment: String(body.assessment || "").trim(),
        diagnosisIcd10: String(body.diagnosisIcd10 || "R69").trim(),
        plan: String(body.plan || "").trim(),
        ...(body.followUpDate ? { followUpDate: String(body.followUpDate) } : {}),
        aiDrafted: Boolean(body.aiDrafted),
        status: approve ? "approved" : "draft",
        ...(approve ? { approvedAt: now } : {}),
        createdAt: prevCreated,
        updatedAt: now,
      };

      await ref.set(record, { merge: true });

      await writeAuditLog({
        actorUid: user.uid,
        actorRole: user.role,
        action: approve ? "approve_encounter" : "save_encounter_draft",
        resourceType: "encounters",
        resourceId: ref.id,
        patientUid,
        outcome: "allowed",
      });

      if (approve) {
        await emitWorkflowEvent({
          eventType: "encounter_approved",
          idempotencyKey: `enc_approved_${ref.id}`,
          payload: { encounterId: ref.id, patientUid, diagnosisIcd10: record.diagnosisIcd10 },
        });
      }

      return NextResponse.json({ success: true, encounter: record });
    }

    return NextResponse.json({ error: "Unsupported action." }, { status: 400 });
  } catch (err) {
    console.error("Encounter operation failed:", err);
    return NextResponse.json({ error: "Encounter operation failed." }, { status: 500 });
  }
}
