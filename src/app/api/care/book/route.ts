import { NextResponse } from "next/server";
import { GoogleGenerativeAI } from "@google/generative-ai";
import { adminDb, requireUser } from "@/lib/server";
import {
  DOCTORS_DIRECTORY,
  HOSPITAL_BED_DIRECTORY,
  DIAGNOSTIC_LABS,
} from "@/lib/careDirectory";

async function buildPreConsultBrief(
  symptoms: string,
  specialty: string,
  esiLevel: number
): Promise<string> {
  const clean = symptoms.trim();
  if (!clean) {
    return `Routine ${specialty} consultation (ESI ${esiLevel}). No acute symptoms pre-reported.`;
  }
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (apiKey && apiKey !== "mock-key") {
    try {
      const genAI = new GoogleGenerativeAI(apiKey);
      const model = genAI.getGenerativeModel({ model: "gemini-3.5-flash-lite" });
      const res = await model.generateContent(
        `Summarize these patient symptoms in 2 short clinical bullets (max 35 words total) for a ${specialty} doctor before consultation (ESI ${esiLevel}): "${clean}"`
      );
      const text = res.response.text().trim();
      if (text) return text;
    } catch {
      // Fallback below
    }
  }
  return `Pre-Consult Brief (ESI ${esiLevel} · ${specialty}): ${clean.slice(0, 140)}${clean.length > 140 ? "..." : ""}`;
}

export async function GET(request: Request) {
  const user = await requireUser(request);
  if (user instanceof NextResponse) return user;

  const { searchParams } = new URL(request.url);
  const scopeAll =
    searchParams.get("scope") === "all" &&
    ["receptionist", "admin", "doctor", "super_admin"].includes(user.role);

  try {
    const db = adminDb();
    const [bookingsSnap, ratingsSnap, bedsSnap, queuesSnap] = await Promise.all([
      scopeAll
        ? db.collection("care_bookings").limit(60).get()
        : db.collection("care_bookings").where("userUid", "==", user.uid).get(),
      db.collection("doctor_ratings").get(),
      db.collection("hospital_bed_inventory").get(),
      db.collection("doctor_queues").get(),
    ]);

    const bookings = bookingsSnap.docs
      .map((d) => ({ id: d.id, ...d.data() }))
      .sort((a, b) =>
        String((b as { createdAt?: string }).createdAt || "").localeCompare(
          String((a as { createdAt?: string }).createdAt || "")
        )
      );

    const ratingStats: Record<string, { sum: number; count: number }> = {};
    ratingsSnap.docs.forEach((d) => {
      const data = d.data() as { doctorId?: string; rating?: number };
      if (!data.doctorId || typeof data.rating !== "number") return;
      if (!ratingStats[data.doctorId]) ratingStats[data.doctorId] = { sum: 0, count: 0 };
      ratingStats[data.doctorId].sum += data.rating;
      ratingStats[data.doctorId].count += 1;
    });

    const bedOverrides: Record<string, { icuBedsAvailable: number; normalBedsAvailable: number }> = {};
    bedsSnap.docs.forEach((d) => {
      const data = d.data() as { icuBedsAvailable?: number; normalBedsAvailable?: number };
      bedOverrides[d.id] = {
        icuBedsAvailable: Number(data.icuBedsAvailable ?? 0),
        normalBedsAvailable: Number(data.normalBedsAvailable ?? 0),
      };
    });

    const doctorQueues: Record<
      string,
      {
        currentServingToken: number;
        lastIssuedToken: number;
        ewmaConsultMinutes: number;
        patientsAhead: number;
        estWaitMinutes: number;
      }
    > = {};
    queuesSnap.docs.forEach((d) => {
      const q = d.data() as {
        currentServingToken?: number;
        lastIssuedToken?: number;
        ewmaConsultMinutes?: number;
      };
      const serving = Number(q.currentServingToken ?? 1);
      const issued = Number(q.lastIssuedToken ?? 1);
      const ewma = Number(q.ewmaConsultMinutes ?? 10);
      const ahead = Math.max(0, issued - serving);
      doctorQueues[d.id] = {
        currentServingToken: serving,
        lastIssuedToken: issued,
        ewmaConsultMinutes: ewma,
        patientsAhead: ahead,
        estWaitMinutes: Math.max(5, Math.round(ahead * ewma)),
      };
    });

    return NextResponse.json({ bookings, ratingStats, bedOverrides, doctorQueues });
  } catch (err) {
    console.error("Failed to fetch care bookings:", err);
    return NextResponse.json({ error: "Could not load bookings." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const user = await requireUser(request);
  if (user instanceof NextResponse) return user;

  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body || typeof body.action !== "string") {
    return NextResponse.json({ error: "Invalid request action." }, { status: 400 });
  }

  const db = adminDb();
  const now = new Date().toISOString();

  try {
    if (body.action === "book_bed") {
      const hospitalId = String(body.hospitalId || "");
      const bedType = body.bedType === "icu" ? "icu" : "normal";
      const patientName = String(body.patientName || user.email || "Patient").trim();
      const patientPhone = String(body.patientPhone || "").trim();

      const hosp = HOSPITAL_BED_DIRECTORY.find((h) => h.id === hospitalId);
      if (!hosp) return NextResponse.json({ error: "Hospital not found." }, { status: 404 });

      const invRef = db.collection("hospital_bed_inventory").doc(hosp.id);
      const bookingRef = db.collection("care_bookings").doc();

      const outcome = await db.runTransaction(async (tx) => {
        const snap = await tx.get(invRef);
        const current = snap.exists
          ? (snap.data() as { icuBedsAvailable: number; normalBedsAvailable: number })
          : { icuBedsAvailable: hosp.icuBedsAvailable, normalBedsAvailable: hosp.normalBedsAvailable };

        const field = bedType === "icu" ? "icuBedsAvailable" : "normalBedsAvailable";
        if ((current[field] ?? 0) <= 0) {
          return { error: `No ${bedType.toUpperCase()} beds available at ${hosp.name}.` };
        }

        const nextCounts = { ...current, [field]: current[field] - 1 };
        tx.set(invRef, nextCounts);
        const booking = {
          id: bookingRef.id,
          type: "bed",
          userUid: user.uid,
          patientName,
          patientPhone,
          providerId: hosp.id,
          providerName: hosp.name,
          subtitle: `${bedType === "icu" ? "ICU Bed" : "Normal Ward Bed"} · ₹${(bedType === "icu" ? hosp.icuRatePerDay : hosp.normalRatePerDay).toLocaleString()}/day`,
          amountInr: bedType === "icu" ? hosp.icuRatePerDay : hosp.normalRatePerDay,
          status: "Confirmed",
          createdAt: now,
        };
        tx.set(bookingRef, booking);
        return { booking, nextCounts };
      });

      if ("error" in outcome) {
        return NextResponse.json({ error: outcome.error }, { status: 409 });
      }
      return NextResponse.json({ success: true, ...outcome });
    }

    if (body.action === "book_lab") {
      const labId = String(body.labId || "");
      const testId = String(body.testId || "");
      const dateSlot = String(body.dateSlot || "Tomorrow · 09:00 AM").trim();
      const homeCollection = Boolean(body.homeCollection);

      const lab = DIAGNOSTIC_LABS.find((l) => l.id === labId);
      const test = lab?.tests.find((t) => t.id === testId);
      if (!lab || !test) {
        return NextResponse.json({ error: "Diagnostic lab or test not found." }, { status: 404 });
      }

      const bookingRef = db.collection("care_bookings").doc();
      const booking = {
        id: bookingRef.id,
        type: "lab",
        userUid: user.uid,
        patientName: String(body.patientName || user.email || "Patient").trim(),
        providerId: lab.id,
        providerName: lab.name,
        subtitle: `${test.name} (${homeCollection ? "Home Collection" : "Lab Visit"}) · ${dateSlot}`,
        amountInr: test.priceInr,
        status: "Scheduled",
        createdAt: now,
      };
      await bookingRef.set(booking);
      return NextResponse.json({ success: true, booking });
    }

    if (body.action === "book_doctor") {
      const doctorId = String(body.doctorId || "");
      const slot = String(body.slot || "10:00 AM").trim();
      const consultMode = body.consultMode === "video" ? "video" : "in_person";
      const esiLevel = Math.min(5, Math.max(1, Number(body.esiLevel) || 3));
      const symptoms = String(body.symptoms || "").trim();

      const doctor = DOCTORS_DIRECTORY.find((d) => d.id === doctorId);
      if (!doctor) {
        return NextResponse.json({ error: "Doctor not found." }, { status: 404 });
      }

      const aiIntakeBrief = await buildPreConsultBrief(symptoms, doctor.specialty, esiLevel);
      const queueRef = db.collection("doctor_queues").doc(doctor.id);
      const bookingRef = db.collection("care_bookings").doc();

      const result = await db.runTransaction(async (tx) => {
        const qSnap = await tx.get(queueRef);
        const qData = qSnap.exists
          ? (qSnap.data() as {
              currentServingToken?: number;
              lastIssuedToken?: number;
              ewmaConsultMinutes?: number;
            })
          : { currentServingToken: 1, lastIssuedToken: 3, ewmaConsultMinutes: 10 };

        const currentServing = Number(qData.currentServingToken ?? 1);
        const nextIssued = Number(qData.lastIssuedToken ?? 3) + 1;
        const ewma = Number(qData.ewmaConsultMinutes ?? 10);
        const isFastTrack = esiLevel <= 2;
        const ahead = Math.max(0, nextIssued - currentServing - 1);
        const estWaitMinutes = isFastTrack
          ? Math.max(5, Math.round(ewma * 0.5))
          : Math.max(5, Math.round(ahead * ewma));

        tx.set(queueRef, {
          currentServingToken: currentServing,
          lastIssuedToken: nextIssued,
          ewmaConsultMinutes: ewma,
          updatedAt: now,
        });

        const booking = {
          id: bookingRef.id,
          type: "doctor",
          userUid: user.uid,
          patientEmail: user.email || "",
          patientName: String(body.patientName || user.email || "Patient").trim(),
          providerId: doctor.id,
          providerName: doctor.name,
          subtitle: `${doctor.specialty} · ${consultMode === "video" ? "Quick Video Consult" : doctor.hospitalName} · ${slot}`,
          amountInr: consultMode === "video" ? Math.round(doctor.consultationFeeInr * 0.8) : doctor.consultationFeeInr,
          consultMode,
          esiLevel,
          priority: isFastTrack ? "Fast-Track (ESI 1-2)" : "Standard Queue",
          tokenNumber: nextIssued,
          queueToken: `T-${nextIssued}`,
          currentServingToken: currentServing,
          estWaitMinutes,
          aiIntakeBrief,
          status: "Booked",
          rated: false,
          createdAt: now,
        };
        tx.set(bookingRef, booking);
        return {
          booking,
          queue: {
            currentServingToken: currentServing,
            lastIssuedToken: nextIssued,
            ewmaConsultMinutes: ewma,
            patientsAhead: Math.max(0, nextIssued - currentServing),
            estWaitMinutes,
          },
        };
      });

      return NextResponse.json({ success: true, ...result });
    }

    if (body.action === "advance_queue") {
      const doctorId = String(body.doctorId || "");
      const bookingId = String(body.bookingId || "");
      const doctor = DOCTORS_DIRECTORY.find((d) => d.id === doctorId);
      if (!doctor) return NextResponse.json({ error: "Doctor not found." }, { status: 404 });

      const queueRef = db.collection("doctor_queues").doc(doctor.id);
      const nextQueue = await db.runTransaction(async (tx) => {
        const snap = await tx.get(queueRef);
        const data = snap.exists
          ? (snap.data() as { currentServingToken?: number; lastIssuedToken?: number; ewmaConsultMinutes?: number })
          : { currentServingToken: 1, lastIssuedToken: 4, ewmaConsultMinutes: 10 };

        const nextServing = Number(data.currentServingToken ?? 1) + 1;
        const lastIssued = Math.max(nextServing, Number(data.lastIssuedToken ?? nextServing));
        // Update EWMA consult time slightly toward faster AI-prepped consultations (8-10 min)
        const ewma = Number((0.4 * 8 + 0.6 * Number(data.ewmaConsultMinutes ?? 10)).toFixed(1));

        tx.set(queueRef, {
          currentServingToken: nextServing,
          lastIssuedToken: lastIssued,
          ewmaConsultMinutes: ewma,
          updatedAt: now,
        });

        return {
          currentServingToken: nextServing,
          lastIssuedToken: lastIssued,
          ewmaConsultMinutes: ewma,
          patientsAhead: Math.max(0, lastIssued - nextServing),
          estWaitMinutes: Math.max(0, Math.round(Math.max(0, lastIssued - nextServing) * ewma)),
        };
      });

      let turnAlertSent = false;
      if (bookingId) {
        const bRef = db.collection("care_bookings").doc(bookingId);
        const bData = (await bRef.get()).data() as { tokenNumber?: number; patientEmail?: string; patientName?: string } | undefined;
        if (bData?.tokenNumber) {
          const away = Math.max(0, bData.tokenNumber - nextQueue.currentServingToken);
          const nextWait = Math.max(0, Math.round(away * nextQueue.ewmaConsultMinutes));
          await bRef.update({
            currentServingToken: nextQueue.currentServingToken,
            estWaitMinutes: nextWait,
          });

          if (away <= 2 && away >= 0) {
            turnAlertSent = true;
            const resendKey = process.env.RESEND_API_KEY;
            if (resendKey && bData.patientEmail) {
              await fetch("https://api.resend.com/emails", {
                method: "POST",
                headers: { Authorization: `Bearer ${resendKey}`, "Content-Type": "application/json" },
                body: JSON.stringify({
                  from: process.env.RESEND_FROM_EMAIL || "MediTrust <onboarding@resend.dev>",
                  to: [bData.patientEmail],
                  subject: `Your Turn Is Almost Here (Token T-${bData.tokenNumber}) — ${doctor.name}`,
                  html: `<p>Hi ${bData.patientName || "Patient"},</p><p>Queue is now serving <strong>T-${nextQueue.currentServingToken}</strong>. Your token <strong>T-${bData.tokenNumber}</strong> is <strong>${away === 0 ? "NOW SERVING" : `${away} patient(s) away`}</strong> (Est. wait: ~${nextWait} mins) with ${doctor.name}.</p>`,
                }),
              }).catch(() => null);
            }
          }
        }
      }

      return NextResponse.json({ success: true, queue: nextQueue, turnAlertSent });
    }

    if (body.action === "rate_doctor") {
      const doctorId = String(body.doctorId || "");
      const bookingId = String(body.bookingId || "");
      const rating = Math.min(5, Math.max(1, Number(body.rating) || 5));
      const review = String(body.review || "").trim();

      const doctor = DOCTORS_DIRECTORY.find((d) => d.id === doctorId);
      if (!doctor) return NextResponse.json({ error: "Doctor not found." }, { status: 404 });

      await db.collection("doctor_ratings").add({
        doctorId,
        bookingId,
        userUid: user.uid,
        rating,
        review,
        createdAt: now,
      });

      if (bookingId) {
        await db.collection("care_bookings").doc(bookingId).update({
          rated: true,
          userRating: rating,
          status: "Completed",
        }).catch(() => null);
      }

      return NextResponse.json({ success: true, rating });
    }

    if (body.action === "reschedule_booking") {
      const id = String(body.id || "");
      const newSlot = String(body.newSlot || "").trim();
      if (!id || !newSlot) {
        return NextResponse.json({ error: "id and newSlot are required." }, { status: 400 });
      }
      const ref = db.collection("care_bookings").doc(id);
      const snap = await ref.get();
      if (!snap.exists) return NextResponse.json({ error: "Booking not found." }, { status: 404 });
      const data = snap.data() as { userUid?: string; subtitle?: string };
      const isDesk = ["receptionist", "admin", "super_admin"].includes(user.role);
      if (data.userUid !== user.uid && !isDesk) {
        return NextResponse.json({ error: "Forbidden." }, { status: 403 });
      }
      await ref.update({
        status: "Rescheduled",
        subtitle: `${(data.subtitle || "").split("·")[0].trim()} · ${newSlot}`,
        updatedAt: now,
      });
      return NextResponse.json({ success: true });
    }

    if (body.action === "cancel_booking") {
      const id = String(body.id || "");
      const ref = db.collection("care_bookings").doc(id);
      const snap = await ref.get();
      if (!snap.exists) return NextResponse.json({ error: "Booking not found." }, { status: 404 });
      const data = snap.data() as { userUid?: string; providerId?: string };
      const isDesk = ["receptionist", "admin", "super_admin"].includes(user.role);
      if (data.userUid !== user.uid && !isDesk) {
        return NextResponse.json({ error: "Forbidden." }, { status: 403 });
      }
      await ref.update({ status: "Cancelled", updatedAt: now });

      // Waitlist redistribution: promote first waitlisted booking for this provider
      let promotedWaitlistId: string | null = null;
      if (data.providerId) {
        const waitSnap = await db
          .collection("care_bookings")
          .where("providerId", "==", data.providerId)
          .where("status", "==", "Waitlisted")
          .limit(1)
          .get();
        if (!waitSnap.empty) {
          const wDoc = waitSnap.docs[0];
          await wDoc.ref.update({ status: "Confirmed (Promoted from Waitlist)", updatedAt: now });
          promotedWaitlistId = wDoc.id;
        }
      }
      return NextResponse.json({ success: true, promotedWaitlistId });
    }

    if (body.action === "join_waitlist") {
      const doctorId = String(body.doctorId || "");
      const doctor = DOCTORS_DIRECTORY.find((d) => d.id === doctorId);
      if (!doctor) return NextResponse.json({ error: "Doctor not found." }, { status: 404 });

      const ref = db.collection("care_bookings").doc();
      const booking = {
        id: ref.id,
        userUid: user.uid,
        patientEmail: user.email || "",
        patientName: user.email?.split("@")[0] || "Patient",
        type: "doctor",
        providerId: doctor.id,
        providerName: doctor.name,
        subtitle: `${doctor.specialty} · Waitlist Queue`,
        amountInr: doctor.consultationFeeInr,
        status: "Waitlisted",
        createdAt: now,
      };
      await ref.set(booking);
      return NextResponse.json({ success: true, booking });
    }

    if (body.action === "check_in") {
      if (!["receptionist", "nurse", "doctor", "admin", "super_admin"].includes(user.role)) {
        return NextResponse.json({ error: "Staff access required." }, { status: 403 });
      }
      const id = String(body.id || "");
      const ref = db.collection("care_bookings").doc(id);
      const snap = await ref.get();
      if (!snap.exists) return NextResponse.json({ error: "Booking not found." }, { status: 404 });
      await ref.update({ status: "Checked In", checkedInAt: now });
      return NextResponse.json({ success: true });
    }

    return NextResponse.json({ error: "Unsupported action." }, { status: 400 });
  } catch (err) {
    console.error("Care booking error:", err);
    return NextResponse.json({ error: "Booking operation failed." }, { status: 500 });
  }
}
