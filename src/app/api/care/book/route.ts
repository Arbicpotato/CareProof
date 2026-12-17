import { NextResponse } from "next/server";
import { adminDb, requireUser } from "@/lib/server";
import {
  DOCTORS_DIRECTORY,
  HOSPITAL_BED_DIRECTORY,
  DIAGNOSTIC_LABS,
} from "@/lib/careDirectory";

export async function GET(request: Request) {
  const user = await requireUser(request);
  if (user instanceof NextResponse) return user;

  try {
    const db = adminDb();
    const [bookingsSnap, ratingsSnap, bedsSnap] = await Promise.all([
      db.collection("care_bookings").where("userUid", "==", user.uid).get(),
      db.collection("doctor_ratings").get(),
      db.collection("hospital_bed_inventory").get(),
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

    return NextResponse.json({ bookings, ratingStats, bedOverrides });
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
      const doctor = DOCTORS_DIRECTORY.find((d) => d.id === doctorId);
      if (!doctor) {
        return NextResponse.json({ error: "Doctor not found." }, { status: 404 });
      }

      const bookingRef = db.collection("care_bookings").doc();
      const booking = {
        id: bookingRef.id,
        type: "doctor",
        userUid: user.uid,
        patientName: String(body.patientName || user.email || "Patient").trim(),
        providerId: doctor.id,
        providerName: doctor.name,
        subtitle: `${doctor.specialty} · ${doctor.hospitalName} · ${slot}`,
        amountInr: doctor.consultationFeeInr,
        status: "Booked",
        rated: false,
        createdAt: now,
      };
      await bookingRef.set(booking);
      return NextResponse.json({ success: true, booking });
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

    return NextResponse.json({ error: "Unsupported action." }, { status: 400 });
  } catch (err) {
    console.error("Care booking error:", err);
    return NextResponse.json({ error: "Booking operation failed." }, { status: 500 });
  }
}
