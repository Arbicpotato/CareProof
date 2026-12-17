# MediTrust

## Setup
1. `npm ci`, then add to `.env.local`:
   - `FIREBASE_SERVICE_ACCOUNT` — service account JSON on one line (Firebase console → Project settings → Service accounts)
   - `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`
2. Deploy the database rules: `npx firebase-tools deploy --only firestore:rules --project <your-project>`
3. Make your first admin: `FIREBASE_SERVICE_ACCOUNT='...' node scripts/set-role.mjs you@example.com admin`
4. Razorpay dashboard → Webhooks: `https://<your-site>/api/razorpay/webhook`, event `payment.captured`.
5. The contract changed, so redeploy it (`npm run chain:deploy`) and set `NEXT_PUBLIC_CONTRACT_ADDRESS`.

`npm run dev` starts the app; `npm run chain:test` runs the contract tests.
