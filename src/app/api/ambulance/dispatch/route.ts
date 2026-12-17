import { NextResponse } from 'next/server';
import { adminDb, requireUser } from '@/lib/server';
import { distanceKm, nearest, type Place } from '@/lib/dispatch';
import { POST as notifyPatient } from '@/app/api/notify-patient/route';

// "Standby" and "Arrived" are what the dispatch tab writes; "available" comes from the seed script.
const FREE = ['available', 'Standby', 'Arrived'];
const AVG_SPEED_KMH = 30; // same assumption as the dispatch tab's ETA

type Hospital = Place & { name: string };
type Ambulance = Place & { vehicleNumber: string; driverName: string; driverPhone: string };

export async function POST(request: Request) {
  const user = await requireUser(request, { staff: true });
  if (user instanceof NextResponse) return user;

  const body = await request.json().catch(() => null);
  const { patientLat: lat, patientLng: lng, patientName, patientPhone } = body ?? {};
  if (typeof lat !== 'number' || typeof lng !== 'number' || !(Math.abs(lat) <= 90 && Math.abs(lng) <= 180)) {
    return NextResponse.json({ error: 'patientLat and patientLng must be valid numbers.' }, { status: 400 });
  }
  const patient = { lat, lng };

  try {
    const db = adminDb();
    const result = await db.runTransaction(async (tx) => {
      const hospitals = await tx.get(db.collection('hospitals').where('availableIcuBeds', '>', 0));
      const ambulances = await tx.get(db.collection('ambulances').where('status', 'in', FREE));

      const hospital = nearest(patient, hospitals.docs.map((d) => ({ ...d.data(), id: d.id }) as Hospital & { availableIcuBeds: number }));
      if (!hospital) return { error: 'No hospital has a free ICU bed.' };
      const ambulance = nearest(patient, ambulances.docs.map((d) => ({ ...d.data(), id: d.id }) as Ambulance));
      if (!ambulance) return { error: 'No ambulance is available.' };

      const km = distanceKm(ambulance, patient) + distanceKm(patient, hospital);
      const etaMinutes = Math.ceil((km / AVG_SPEED_KMH) * 60);

      tx.update(db.collection('hospitals').doc(hospital.id), { availableIcuBeds: hospital.availableIcuBeds - 1 });
      tx.update(db.collection('ambulances').doc(ambulance.id), {
        status: 'en_route',
        destinationHospitalId: hospital.id,
        etaMinutes,
        step: 0,
      });
      tx.create(db.collection('logs').doc(), {
        type: 'transit',
        message: `Ambulance ${ambulance.vehicleNumber} dispatched to ${hospital.name}. ETA ${etaMinutes} min.`,
        timestamp: new Date().toISOString(),
      });
      return { hospital, ambulance, etaMinutes };
    });

    if ('error' in result) return NextResponse.json({ error: result.error }, { status: 409 });
    const { hospital, ambulance, etaMinutes } = result;

    // The bed and ambulance are already reserved, so a failed alert must not fail the dispatch.
    let alert = 'skipped';
    if (patientPhone) {
      try {
        const res = await notifyPatient(
          new Request(request.url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: request.headers.get('authorization')! },
            body: JSON.stringify({
              eventType: 'ambulance_dispatch',
              patientName,
              patientPhone,
              ambulanceVehicle: ambulance.vehicleNumber,
              driverName: ambulance.driverName,
              driverPhone: ambulance.driverPhone,
              hospitalName: hospital.name,
            }),
          }),
        );
        alert = (await res.json()).deliveryStatus ?? 'failed';
      } catch {
        alert = 'failed';
      }
    }

    return NextResponse.json({
      success: true,
      hospitalId: hospital.id,
      hospitalName: hospital.name,
      ambulanceId: ambulance.id,
      vehicleNumber: ambulance.vehicleNumber,
      etaMinutes,
      alert,
    });
  } catch (err) {
    console.error('Dispatch failed:', err);
    return NextResponse.json({ error: 'Dispatch failed. Please try again.' }, { status: 500 });
  }
}
