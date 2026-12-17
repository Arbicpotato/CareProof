// Seeds demo hospitals + ambulances for /api/ambulance/dispatch. Safe to re-run: it resets them.
// Run from the project root:  node --env-file=.env.local scripts/seed-dispatch.mjs
import { cert, initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';

const raw = process.env.FIREBASE_SERVICE_ACCOUNT;
if (!raw) {
  console.error('FIREBASE_SERVICE_ACCOUNT missing. Run: node --env-file=.env.local scripts/seed-dispatch.mjs');
  process.exit(1);
}
const db = getFirestore(initializeApp({ credential: cert(JSON.parse(raw)) }));

// Fictional names and placeholder phones, approximate Thane/Mumbai coordinates.
const hospitals = {
  'demo-hospital-1': { name: 'Thane Cardiac Care Centre', lat: 19.2183, lng: 72.9781, availableIcuBeds: 4, address: 'Thane West', phone: '+91 00000 00001' },
  'demo-hospital-2': { name: 'Lakeside Trauma Hospital', lat: 19.186, lng: 72.975, availableIcuBeds: 2, address: 'Lake Road, Thane', phone: '+91 00000 00002' },
  'demo-hospital-3': { name: 'Mulund Neuro and Spine Institute', lat: 19.172, lng: 72.956, availableIcuBeds: 3, address: 'Mulund West, Mumbai', phone: '+91 00000 00003' },
};
// `name` and status 'available' stay for the dispatch API; the rest is what the dispatch tab displays.
const ambulance = (name, vehicleNumber, driverName, n, lat, lng) =>
  ({ name, vehicleNumber, driverName, driverPhone: `+91 00000 0001${n}`, lat, lng, status: 'available', step: 0 });
const ambulances = {
  'demo-ambulance-1': ambulance('AMB-101', 'MH-04-AX-0101', 'Demo Driver 1', 1, 19.2, 72.97),
  'demo-ambulance-2': ambulance('AMB-102', 'MH-04-AX-0102', 'Demo Driver 2', 2, 19.21, 72.965),
  'demo-ambulance-3': ambulance('AMB-103', 'MH-03-AX-0103', 'Demo Driver 3', 3, 19.175, 72.95),
};

const batch = db.batch();
for (const [id, h] of Object.entries(hospitals)) batch.set(db.collection('hospitals').doc(id), h);
for (const [id, a] of Object.entries(ambulances)) batch.set(db.collection('ambulances').doc(id), a);
await batch.commit();
console.log(`Seeded ${Object.keys(hospitals).length} hospitals and ${Object.keys(ambulances).length} ambulance(s).`);
