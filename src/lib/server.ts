import { cert, getApps, initializeApp, applicationDefault } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import { NextResponse } from 'next/server';

function app() {
  const json = process.env.FIREBASE_SERVICE_ACCOUNT;
  return getApps()[0] ?? initializeApp({ credential: json ? cert(JSON.parse(json)) : applicationDefault() });
}
export const adminDb = () => getFirestore(app());

export const isStaff = (role?: unknown) => role === 'admin' || role === 'doctor';

/** Returns the signed-in user, or an error response to return as is. */
export async function requireUser(request: Request, { staff = false } = {}) {
  const token = request.headers.get('authorization')?.replace(/^Bearer /, '');
  try {
    if (!token) throw new Error('no token');
    const user = await getAuth(app()).verifyIdToken(token);
    if (staff && !isStaff(user.role)) {
      return NextResponse.json({ error: 'Hospital or admin access required.' }, { status: 403 });
    }
    return user;
  } catch {
    return NextResponse.json({ error: 'Please sign in again.' }, { status: 401 });
  }
}
