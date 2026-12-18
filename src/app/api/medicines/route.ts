import { NextResponse } from "next/server";
import { GoogleGenerativeAI } from "@google/generative-ai";
import { adminDb, requireUser } from "@/lib/server";
import { runLstmAdherenceModel } from "@/lib/sequenceModel";

export interface MedicineScheduleItem {
  id: string;
  userUid: string;
  patientEmail: string;
  medicineName: string;
  dosage: string;
  scheduledTime: string; // HH:MM (24h)
  mealTiming: string;
  notes?: string;
  plainExplanation?: string;
  preferredLanguage?: string;
  takenToday: boolean;
  lastTakenAt?: string;
  lastNotifiedDate?: string;
  createdAt: string;
}

export async function GET(request: Request) {
  const user = await requireUser(request);
  if (user instanceof NextResponse) return user;

  try {
    const snap = await adminDb()
      .collection("medicine_schedules")
      .where("userUid", "==", user.uid)
      .get();

    const items = snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<MedicineScheduleItem, "id">) }))
      .sort((a, b) => a.scheduledTime.localeCompare(b.scheduledTime));

    const adherenceForecast = runLstmAdherenceModel(items);

    return NextResponse.json({ items, adherenceForecast });
  } catch (err) {
    console.error("Failed to fetch medicine schedules:", err);
    return NextResponse.json({ error: "Could not load medicine schedules." }, { status: 500 });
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
  const todayStr = now.slice(0, 10);

  try {
    if (body.action === "add") {
      const medicineName = String(body.medicineName || "").trim();
      const dosage = String(body.dosage || "1 tablet").trim();
      const scheduledTime = String(body.scheduledTime || "08:00").trim();
      const mealTiming = String(body.mealTiming || "After Food").trim();
      const notes = String(body.notes || "").trim();

      if (!medicineName || !/^\d{2}:\d{2}$/.test(scheduledTime)) {
        return NextResponse.json(
          { error: "Medicine name and valid HH:MM time are required." },
          { status: 400 }
        );
      }

      const ref = db.collection("medicine_schedules").doc();
      const item: MedicineScheduleItem = {
        id: ref.id,
        userUid: user.uid,
        patientEmail: user.email || "",
        medicineName,
        dosage,
        scheduledTime,
        mealTiming,
        notes,
        takenToday: false,
        createdAt: now,
      };
      await ref.set(item);
      return NextResponse.json({ success: true, item });
    }

    if (body.action === "parse_prescription") {
      const imageBase64 = String(body.imageBase64 || "");
      const mimeType = String(body.mimeType || "image/jpeg");
      if (!imageBase64) {
        return NextResponse.json({ error: "imageBase64 is required." }, { status: 400 });
      }

      const apiKey = process.env.GEMINI_API_KEY?.trim();
      if (!apiKey || apiKey === "mock-key") {
        return NextResponse.json(
          { error: "GEMINI_API_KEY is not configured for prescription scanning." },
          { status: 503 }
        );
      }

      const genAI = new GoogleGenerativeAI(apiKey);
      const model = genAI.getGenerativeModel({
        model: "gemini-3.5-flash-lite",
        generationConfig: { responseMimeType: "application/json" },
      });

      const prompt = `
        Extract all prescribed medicines from this prescription image/PDF into strict JSON:
        {
          "medicines": [
            {
              "medicineName": "string",
              "dosage": "string (e.g. 500mg / 1 tablet)",
              "scheduledTime": "HH:MM in 24-hour format (e.g. 08:30, 13:30, 21:00)",
              "mealTiming": "Before Breakfast | After Breakfast | After Lunch | Before Dinner | Bedtime",
              "notes": "short instruction"
            }
          ]
        }
      `;

      const result = await model.generateContent([
        prompt,
        { inlineData: { data: imageBase64, mimeType } },
      ]);
      const raw = result.response.text();
      const s = raw.indexOf("{");
      const e = raw.lastIndexOf("}");
      if (s === -1 || e <= s) {
        return NextResponse.json({ error: "Could not parse prescription." }, { status: 500 });
      }

      const parsed = JSON.parse(raw.substring(s, e + 1)) as {
        medicines?: {
          medicineName?: string;
          dosage?: string;
          scheduledTime?: string;
          mealTiming?: string;
          notes?: string;
        }[];
      };

      const created: MedicineScheduleItem[] = [];
      for (const m of parsed.medicines || []) {
        if (!m.medicineName) continue;
        const ref = db.collection("medicine_schedules").doc();
        const time = /^\d{2}:\d{2}$/.test(String(m.scheduledTime || "")) ? String(m.scheduledTime) : "09:00";
        const item: MedicineScheduleItem = {
          id: ref.id,
          userUid: user.uid,
          patientEmail: user.email || "",
          medicineName: String(m.medicineName).trim(),
          dosage: String(m.dosage || "1 dose").trim(),
          scheduledTime: time,
          mealTiming: String(m.mealTiming || "After Food").trim(),
          notes: String(m.notes || "").trim(),
          takenToday: false,
          createdAt: now,
        };
        await ref.set(item);
        created.push(item);
      }

      return NextResponse.json({ success: true, items: created });
    }

    if (body.action === "mark_taken") {
      const id = String(body.id || "");
      const ref = db.collection("medicine_schedules").doc(id);
      const snap = await ref.get();
      if (!snap.exists || snap.data()?.userUid !== user.uid) {
        return NextResponse.json({ error: "Schedule not found." }, { status: 404 });
      }
      const nextTaken = !Boolean(snap.data()?.takenToday);
      await ref.update({ takenToday: nextTaken, lastTakenAt: nextTaken ? now : "" });
      return NextResponse.json({ success: true, takenToday: nextTaken });
    }

    if (body.action === "delete") {
      const id = String(body.id || "");
      const ref = db.collection("medicine_schedules").doc(id);
      const snap = await ref.get();
      if (!snap.exists || snap.data()?.userUid !== user.uid) {
        return NextResponse.json({ error: "Schedule not found." }, { status: 404 });
      }
      await ref.delete();
      return NextResponse.json({ success: true });
    }

    if (body.action === "translate") {
      const text = String(body.text || "").trim();
      const language = String(body.language || "Hindi").trim();
      const id = String(body.id || "").trim();
      if (!text) {
        return NextResponse.json({ error: "Text or medical term is required." }, { status: 400 });
      }

      const glossary: Record<string, string> = {
        od: "Once a day",
        bd: "Twice a day (morning & night)",
        bid: "Twice a day (morning & night)",
        tid: "Three times a day",
        tds: "Three times a day",
        qid: "Four times a day",
        hs: "At bedtime before sleeping",
        ac: "Before meals (empty stomach)",
        pc: "After meals",
        sos: "Only when needed (e.g., pain/fever)",
        prn: "Only when needed",
        stat: "Immediately (single urgent dose)",
      };

      const tokens = text.toLowerCase().split(/[\s,./;()]+/);
      const matchedTerms = Array.from(new Set(tokens.filter((t) => glossary[t]))).map((t) => ({
        term: t.toUpperCase(),
        simpleMeaning: glossary[t],
      }));

      let plainExplanation =
        matchedTerms.length > 0
          ? matchedTerms.map((m) => `${m.term}: ${m.simpleMeaning}`).join(" · ")
          : `Plain-language guide (${language}): ${text}`;

      const apiKey = process.env.GEMINI_API_KEY?.trim();
      if (apiKey && apiKey !== "mock-key") {
        try {
          const genAI = new GoogleGenerativeAI(apiKey);
          const model = genAI.getGenerativeModel({
            model: "gemini-3.5-flash-lite",
            generationConfig: { responseMimeType: "application/json" },
          });
          const prompt = `
            A patient struggles with medical terminology. Translate and explain the following prescription/medical note in simple, everyday ${language} (avoiding complex jargon; write clearly for a layperson).
            Return strict JSON:
            {
              "plainExplanation": "clear 1-2 sentence instruction in ${language}",
              "jargonExplained": [{ "term": "string", "simpleMeaning": "string in ${language}" }]
            }
            INPUT: "${text}"
          `;
          const res = await model.generateContent(prompt);
          const raw = res.response.text();
          const s = raw.indexOf("{");
          const e = raw.lastIndexOf("}");
          if (s !== -1 && e > s) {
            const parsed = JSON.parse(raw.substring(s, e + 1)) as {
              plainExplanation?: string;
              jargonExplained?: { term: string; simpleMeaning: string }[];
            };
            if (parsed.plainExplanation?.trim()) {
              plainExplanation = parsed.plainExplanation.trim();
            }
            if (Array.isArray(parsed.jargonExplained) && parsed.jargonExplained.length > 0) {
              matchedTerms.splice(0, matchedTerms.length, ...parsed.jargonExplained.slice(0, 5));
            }
          }
        } catch {
          // Keep glossary fallback
        }
      }

      if (id) {
        await db
          .collection("medicine_schedules")
          .doc(id)
          .update({ plainExplanation, preferredLanguage: language })
          .catch(() => null);
      }

      return NextResponse.json({ success: true, language, plainExplanation, jargonExplained: matchedTerms });
    }

    if (body.action === "send_reminder") {
      const id = String(body.id || "");
      const ref = db.collection("medicine_schedules").doc(id);
      const snap = await ref.get();
      if (!snap.exists || snap.data()?.userUid !== user.uid) {
        return NextResponse.json({ error: "Schedule not found." }, { status: 404 });
      }
      const item = snap.data() as MedicineScheduleItem;
      const toEmail = user.email || item.patientEmail;
      let emailStatus: "sent" | "logged_only" | "failed" = "logged_only";

      const resendKey = process.env.RESEND_API_KEY;
      if (resendKey && toEmail) {
        try {
          const res = await fetch("https://api.resend.com/emails", {
            method: "POST",
            headers: {
              Authorization: `Bearer ${resendKey}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              from: process.env.RESEND_FROM_EMAIL || "MediTrust <onboarding@resend.dev>",
              to: [toEmail],
              subject: `Medicine Reminder: Take ${item.medicineName} (${item.dosage}) at ${item.scheduledTime}`,
              html: `
                <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 520px; margin: 0 auto; padding: 24px; border: 1px solid #E2E8F0; border-radius: 12px; color: #0F172A;">
                  <strong style="color: #0F766E; font-size: 16px;">MediTrust Medicine Reminder</strong>
                  <h2 style="font-size: 18px; margin: 12px 0 8px;">Time to take ${item.medicineName}</h2>
                  <p style="font-size: 14px; color: #334155; line-height: 1.6;">
                    Scheduled Time: <strong>${item.scheduledTime}</strong><br/>
                    Dosage: <strong>${item.dosage}</strong><br/>
                    Timing: <strong>${item.mealTiming}</strong>
                    ${item.notes ? `<br/>Instructions: ${item.notes}` : ""}
                    ${item.plainExplanation ? `<br/><strong>Simple Guide (${item.preferredLanguage || "Plain"}):</strong> ${item.plainExplanation}` : ""}
                  </p>
                  <p style="font-size: 12px; color: #64748B; margin-top: 16px;">
                    Wishing you a speedy recovery — Team MediTrust
                  </p>
                </div>
              `,
            }),
          });
          emailStatus = res.ok ? "sent" : "failed";
        } catch {
          emailStatus = "failed";
        }
      }

      await ref.update({ lastNotifiedDate: todayStr });
      await db.collection("notifications").add({
        type: "medicine_reminder",
        patientEmail: toEmail,
        alertMessage: `Medicine reminder sent for ${item.medicineName} (${item.dosage} · ${item.scheduledTime}).`,
        emailStatus,
        timestamp: now,
      }).catch(() => null);

      return NextResponse.json({ success: true, emailStatus });
    }

    if (body.action === "forecast_adherence") {
      const snap = await db
        .collection("medicine_schedules")
        .where("userUid", "==", user.uid)
        .get();
      const items = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<MedicineScheduleItem, "id">) }))
        .sort((a, b) => a.scheduledTime.localeCompare(b.scheduledTime));

      const adherenceForecast = runLstmAdherenceModel(items);
      let earlyNudgeSent = false;

      if (body.triggerEarlyNudge && adherenceForecast.highestRiskDose) {
        const target = adherenceForecast.highestRiskDose;
        const toEmail = user.email || items.find((i) => i.id === target.id)?.patientEmail;
        await db.collection("notifications").add({
          type: "lstm_early_nudge",
          patientEmail: toEmail || "",
          medicineName: target.medicineName,
          scheduledTime: target.scheduledTime,
          recommendedNudgeTime: target.recommendedNudgeTime,
          missProbability: target.missProbability,
          alertMessage: `[LSTM Early Nudge] ${target.medicineName} (${target.scheduledTime}) has ${target.missProbability}% miss risk — nudging early at ${target.recommendedNudgeTime}.`,
          timestamp: now,
        }).catch(() => null);
        earlyNudgeSent = true;
      }

      return NextResponse.json({ success: true, adherenceForecast, earlyNudgeSent });
    }

    return NextResponse.json({ error: "Unsupported action." }, { status: 400 });
  } catch (err) {
    console.error("Medicine schedule error:", err);
    return NextResponse.json({ error: "Medicine operation failed." }, { status: 500 });
  }
}
