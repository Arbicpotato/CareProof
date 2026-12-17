import { cert, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';

const raw = process.env.FIREBASE_SERVICE_ACCOUNT;
if (!raw) throw new Error('FIREBASE_SERVICE_ACCOUNT is not set (one-line service-account JSON in .env.local)');

// Reuse the app across hot reloads in dev.
const app = getApps()[0] ?? initializeApp({ credential: cert(JSON.parse(raw)) });

export const adminDb = getFirestore(app);
export const adminAuth = getAuth(app);
