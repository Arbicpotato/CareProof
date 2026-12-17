// Usage: FIREBASE_SERVICE_ACCOUNT='{...}' node scripts/set-role.mjs someone@example.com admin|doctor|none
import { cert, initializeApp, applicationDefault } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';

const [email, role] = process.argv.slice(2);
if (!email || !['admin', 'doctor', 'none'].includes(role)) throw new Error('Usage: set-role.mjs <email> admin|doctor|none');
const json = process.env.FIREBASE_SERVICE_ACCOUNT;
initializeApp({ credential: json ? cert(JSON.parse(json)) : applicationDefault() });
const user = await getAuth().getUserByEmail(email);
await getAuth().setCustomUserClaims(user.uid, role === 'none' ? {} : { role });
console.log(`${email} is now ${role}. They must sign out and in again.`);
