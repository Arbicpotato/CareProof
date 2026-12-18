import { NextResponse } from "next/server";
import { GoogleGenerativeAI } from "@google/generative-ai";
import { adminDb, requireUser } from "@/lib/server";

export interface HealthReportRecord {
  id: string;
  userUid: string;
  hospitalName: string;
  testType: string;
  reportDate: string; // YYYY-MM-DD
  summary: string;
  fileUrl?: string;
  amountInr?: number;
  createdAt: string;
}

export interface FollowUpRecord {
  id: string;
  userUid: string;
  title: string;
  hospitalName: string;
  followUpDate: string;
  notes?: string;
  completed: boolean;
  createdAt: string;
}

export interface BillTransparencyResult {
  treatmentExplanation: string;
  chargeBreakdown: { category: string; amountInr: number; status: "Standard" | "Verify" }[];
  flaggedExtras: string[];
}

export async function GET(request: Request) {
  const user = await requireUser(request);
  if (user instanceof NextResponse) return user;

  try {
    const db = adminDb();
    const [reportsSnap, followUpsSnap, bookingsSnap, medsSnap] = await Promise.all([
      db.collection("health_reports").where("userUid", "==", user.uid).get(),
      db.collection("health_followups").where("userUid", "==", user.uid).get(),
      db.collection("care_bookings").where("userUid", "==", user.uid).get(),
      db.collection("medicine_schedules").where("userUid", "==", user.uid).get(),
    ]);

    const reports = reportsSnap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<HealthReportRecord, "id">) }))
      .sort((a, b) => b.reportDate.localeCompare(a.reportDate));

    const followUps = followUpsSnap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<FollowUpRecord, "id">) }))
      .sort((a, b) => a.followUpDate.localeCompare(b.followUpDate));

    const appointments = bookingsSnap.docs
      .map((d) => ({ id: d.id, ...d.data() }))
      .slice(0, 10);

    const medicines = medsSnap.docs
      .map((d) => ({ id: d.id, ...d.data() }))
      .slice(0, 10);

    return NextResponse.json({ reports, followUps, appointments, medicines });
  } catch (err) {
    console.error("Failed to load Health Passport:", err);
    return NextResponse.json({ error: "Could not load Health Passport." }, { status: 500 });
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
    if (body.action === "add_report") {
      const hospitalName = String(body.hospitalName || "").trim();
      const testType = String(body.testType || "").trim();
      const reportDate = String(body.reportDate || now.slice(0, 10)).trim();
      const summary = String(body.summary || "").trim();
      const fileUrl = String(body.fileUrl || "").trim();
      const amountInr = Number(body.amountInr || 0);

      if (!hospitalName || !testType) {
        return NextResponse.json({ error: "Hospital name and test/report type are required." }, { status: 400 });
      }

      // Check for recent identical/similar test within 60 days to prevent repeated tests
      const existingSnap = await db.collection("health_reports").where("userUid", "==", user.uid).get();
      const normType = testType.toLowerCase();
      const recentMatch = existingSnap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<HealthReportRecord, "id">) }))
        .find((r) => {
          const sameTest = r.testType.toLowerCase().includes(normType) || normType.includes(r.testType.toLowerCase());
          const daysDiff = Math.abs(Date.parse(reportDate) - Date.parse(r.reportDate)) / 86400000;
          return sameTest && Number.isFinite(daysDiff) && daysDiff <= 60;
        });

      const ref = db.collection("health_reports").doc();
      const report: HealthReportRecord = {
        id: ref.id,
        userUid: user.uid,
        hospitalName,
        testType,
        reportDate,
        summary: summary || `${testType} completed at ${hospitalName}.`,
        fileUrl,
        amountInr: Number.isFinite(amountInr) ? amountInr : 0,
        createdAt: now,
      };
      await ref.set(report);

      return NextResponse.json({
        success: true,
        report,
        repeatAlert: recentMatch
          ? `Repeated-Test Alert: You already have a ${recentMatch.testType} from ${recentMatch.hospitalName} on ${recentMatch.reportDate}. Share that report to avoid paying twice!`
          : null,
      });
    }

    if (body.action === "check_repeat") {
      const testType = String(body.testType || "").trim().toLowerCase();
      if (!testType) return NextResponse.json({ duplicate: null });

      const snap = await db.collection("health_reports").where("userUid", "==", user.uid).get();
      const nowMs = Date.now();
      const match = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<HealthReportRecord, "id">) }))
        .find((r) => {
          const same = r.testType.toLowerCase().includes(testType) || testType.includes(r.testType.toLowerCase());
          const daysAgo = (nowMs - Date.parse(r.reportDate)) / 86400000;
          return same && Number.isFinite(daysAgo) && daysAgo <= 60;
        });

      return NextResponse.json({ duplicate: match || null });
    }

    if (body.action === "add_followup") {
      const title = String(body.title || "").trim();
      const hospitalName = String(body.hospitalName || "").trim();
      const followUpDate = String(body.followUpDate || "").trim();
      const notes = String(body.notes || "").trim();

      if (!title || !followUpDate) {
        return NextResponse.json({ error: "Follow-up title and date are required." }, { status: 400 });
      }

      const ref = db.collection("health_followups").doc();
      const followUp: FollowUpRecord = {
        id: ref.id,
        userUid: user.uid,
        title,
        hospitalName: hospitalName || "Primary Clinic",
        followUpDate,
        notes,
        completed: false,
        createdAt: now,
      };
      await ref.set(followUp);

      if (process.env.RESEND_API_KEY && user.email) {
        await fetch("https://api.resend.com/emails", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            from: process.env.RESEND_FROM_EMAIL || "MediTrust <onboarding@resend.dev>",
            to: [user.email],
            subject: `Follow-Up Scheduled: ${title} on ${followUpDate}`,
            html: `<p>Hi,</p><p>Your follow-up <strong>${title}</strong> at <strong>${followUp.hospitalName}</strong> is scheduled for <strong>${followUpDate}</strong>.</p>${notes ? `<p>Notes: ${notes}</p>` : ""}<p>— Team MediTrust</p>`,
          }),
        }).catch(() => null);
      }

      return NextResponse.json({ success: true, followUp });
    }

    if (body.action === "toggle_followup") {
      const id = String(body.id || "");
      const ref = db.collection("health_followups").doc(id);
      const snap = await ref.get();
      if (!snap.exists || snap.data()?.userUid !== user.uid) {
        return NextResponse.json({ error: "Follow-up not found." }, { status: 404 });
      }
      const nextCompleted = !Boolean(snap.data()?.completed);
      await ref.update({ completed: nextCompleted });
      return NextResponse.json({ success: true, completed: nextCompleted });
    }

    if (body.action === "explain_bill") {
      const billText = String(body.billText || "").trim();
      const imageBase64 = String(body.imageBase64 || "").trim();
      const mimeType = String(body.mimeType || "image/jpeg");

      if (!billText && !imageBase64) {
        return NextResponse.json({ error: "Provide bill text or upload a bill image." }, { status: 400 });
      }

      const fallback: BillTransparencyResult = {
        treatmentExplanation:
          "Itemized hospital bill reviewed. Ask your billing desk to confirm any miscellaneous or consumable charges before final settlement.",
        chargeBreakdown: [
          { category: "Clinical Procedure / Consultation", amountInr: 12000, status: "Standard" },
          { category: "Diagnostics & Lab Panel", amountInr: 3500, status: "Standard" },
          { category: "Consumables & Misc. Surcharges", amountInr: 2500, status: "Verify" },
        ],
        flaggedExtras: [
          "Verify whether any repeated lab tests or non-itemized 'misc/administrative' surcharges can be waived.",
        ],
      };

      const apiKey = process.env.GEMINI_API_KEY?.trim();
      if (!apiKey || apiKey === "mock-key") {
        return NextResponse.json({ success: true, analysis: fallback, source: "fallback" });
      }

      try {
        const genAI = new GoogleGenerativeAI(apiKey);
        const model = genAI.getGenerativeModel({
          model: "gemini-3.5-flash-lite",
          generationConfig: { responseMimeType: "application/json" },
        });
        const prompt = `
          You are a patient billing & treatment transparency advocate.
          Analyze the hospital bill / treatment summary and explain clearly in plain language:
          {
            "treatmentExplanation": "2-sentence plain-language explanation of the treatment and charges",
            "chargeBreakdown": [{ "category": "string", "amountInr": number, "status": "Standard" | "Verify" }],
            "flaggedExtras": ["list any unclear additional charges, duplicate tests, or unexplained fees"]
          }
          BILL TEXT: "${billText || "See attached bill image"}"
        `;
        const parts = imageBase64
          ? [prompt, { inlineData: { data: imageBase64, mimeType } }]
          : [prompt];
        const res = await model.generateContent(parts);
        const raw = res.response.text();
        const s = raw.indexOf("{");
        const e = raw.lastIndexOf("}");
        if (s !== -1 && e > s) {
          const parsed = JSON.parse(raw.substring(s, e + 1)) as Partial<BillTransparencyResult>;
          return NextResponse.json({
            success: true,
            analysis: {
              treatmentExplanation: parsed.treatmentExplanation || fallback.treatmentExplanation,
              chargeBreakdown: Array.isArray(parsed.chargeBreakdown) ? parsed.chargeBreakdown : fallback.chargeBreakdown,
              flaggedExtras: Array.isArray(parsed.flaggedExtras) ? parsed.flaggedExtras : [],
            },
            source: "gemini",
          });
        }
      } catch {
        // Fallback below
      }
      return NextResponse.json({ success: true, analysis: fallback, source: "fallback" });
    }

    return NextResponse.json({ error: "Unsupported action." }, { status: 400 });
  } catch (err) {
    console.error("Health Passport error:", err);
    return NextResponse.json({ error: "Health Passport operation failed." }, { status: 500 });
  }
}
