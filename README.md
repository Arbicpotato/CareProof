# MediTrust (CareProof)

**AI-assisted healthcare coordination and verified medical crowdfunding platform** built with Next.js 16, React 19, TypeScript, Firebase, AWS (`ap-south-1`), and Google Gemini.

---

## Overview

During medical emergencies, families often face fragmented hospital workflows, unreadable prescriptions, delayed triage, and distrust around medical crowdfunding. **MediTrust** brings **10 role-based healthcare workspaces** and a **verified donor trust loop** into one unified application:

- **Patients & Families:** Assess urgency, upload hospital bills securely, apply PM-JAY gap-funding estimates, book nearby hospitals/labs/beds, view unified health records, and receive **Hindi & Marathi** medicine reminders with voice readout.
- **Donors & CSR Teams:** Inspect hospital-verified campaigns without logging in via public QR-shareable pages (`/campaign/[id]`), pay through Razorpay Checkout, verify sample receipts (`/verify/[receiptId]`), and receive automated thank-you & **3-stage milestone (30% / 40% / 30%)** impact emails.
- **Doctors, Nurses & Hospital Staff:** Manage consultations (with human-approved AI note drafts), nursing tasks, reception queues, lab orders/samples, pharmacy inventory/expiry alerts, billing/insurance claims, and ambulance dispatch.
- **Admins:** Verify appeals with document tampering checks, duplicate-appeal detection, and a **Fraud-Ring Entity-Link Graph**, and trigger milestone release updates.

---

## Key Features

- **AI Emergency Triage & 3D Body View:** Accepts typed or multilingual voice symptoms, validates against non-clinical gibberish (`HTTP 400`), classifies **ESI Level 1–5** with live **Gemini 3.5 Flash Lite**, honestly flags Live AI vs. Baseline Fallback, and highlights the affected organ system on an interactive 3D Digital Twin.
- **PM-JAY / Govt Scheme Gap Estimator:** Deducts eligible government package coverage so crowdfunding targets reflect only the uninsured out-of-pocket gap.
- **Bill Forensics, Vision OCR & Duplicate Detection:** Error Level Analysis (ELA) tampering checks, structured OCR field extraction, 3072-dim embedding duplicate-appeal detection (`gemini-embedding-001`), and **private Amazon S3 storage** with 1-hour presigned download URLs.
- **Closed-Loop Trust & Payments:** Razorpay Standard Checkout with constant-time HMAC-SHA256 verification, QR codes, Fraud-Ring Graph detection, and automated **Amazon SES / Resend** emails.
- **Medicine Reminders (Hindi & Marathi):** Photo prescription scanning, scheduled browser + email alerts, smart missed-dose forecasting, native Devanagari glossaries/translation, and one-tap **Listen** voice readout.
- **Live Hospital Operations & Health Passport:** Real-time ICU/general bed availability and OPD queue tokens via Firestore `onSnapshot`, live Ambulance Dispatch map with transit vitals alerts, and **HL7 FHIR R4** health record export.

---

## Tech Stack

- **Frontend:** Next.js 16 (App Router, Turbopack), React 19, TypeScript, Tailwind CSS, Three.js, Leaflet, Framer Motion
- **Backend & Data:** 33 auth-guarded Next.js API routes, Firebase Auth (custom claims + 10-role RBAC), Cloud Firestore (`firestore.rules`)
- **AWS (`ap-south-1`, AWS SDK v3):**
  - **Active:** **Amazon S3** (`appeals/*` private storage + presigned URLs), **Amazon SES** (transactional emails), **AWS IAM** (least-privilege inline policy), **AWS Amplify Hosting** readiness (Compute role)
  - **Adapter-ready:** **Amazon Bedrock** (`Nova Lite`, `Titan Text Embeddings V2`), **Amazon Textract** (`DetectDocumentText`), and **Amazon SNS** (`Publish`) in `src/lib/aws.ts` — gracefully fails over to Gemini when restricted by account SCP
- **AI / ML:** Google Gemini (`gemini-3.5-flash-lite` & `gemini-embedding-001`), plus lightweight in-process 2-stage BM25 + Entity Cross-Encoder RAG, Bi-GRU vitals scoring, LSTM adherence forecasting, and Fraud-Ring Graph analysis
- **Payments & Email:** Razorpay Standard Checkout, Amazon SES, Resend

---

## Local Setup

1. **Install dependencies:**
   ```bash
   npm ci
   ```

2. **Create `.env.local`** (never commit secrets):
   ```env
   # Firebase Client
   NEXT_PUBLIC_FIREBASE_API_KEY=...
   NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN=...
   NEXT_PUBLIC_FIREBASE_PROJECT_ID=...
   NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET=...
   NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID=...
   NEXT_PUBLIC_FIREBASE_APP_ID=...

   # Firebase Admin (single-line service account JSON)
   FIREBASE_SERVICE_ACCOUNT='{"type":"service_account",...}'

   # Gemini AI (primary live AI + 3072-dim embeddings)
   GEMINI_API_KEY=...

   # AWS (ap-south-1) — S3 private proofs & SES email
   AWS_REGION=ap-south-1
   AWS_ACCESS_KEY_ID=...
   AWS_SECRET_ACCESS_KEY=...
   S3_BUCKET=...
   SES_FROM_EMAIL=CareProof <you@verified-email.com>
   # Optional: leave blank to skip Bedrock and go straight to Gemini
   BEDROCK_MODEL_ID=

   # Razorpay
   NEXT_PUBLIC_RAZORPAY_KEY_ID=...
   RAZORPAY_KEY_ID=...
   RAZORPAY_KEY_SECRET=...
   RAZORPAY_WEBHOOK_SECRET=

   # Email fallback / Optional SMS & IPFS
   RESEND_API_KEY=
   RESEND_FROM_EMAIL=MediTrust <onboarding@resend.dev>
   PINATA_JWT=
   TWILIO_ACCOUNT_SID=
   TWILIO_AUTH_TOKEN=
   TWILIO_FROM_NUMBER=
   ```

3. **Deploy Firestore rules:**
   ```bash
   npx firebase-tools deploy --only firestore:rules --project <your-project>
   ```

4. **Assign an admin role:**
   ```bash
   FIREBASE_SERVICE_ACCOUNT='...' node scripts/set-role.mjs you@example.com admin
   ```

5. **Run locally:**
   ```bash
   # Development
   npm run dev

   # Fast production preview (recommended for demos)
   npm run build
   npm run start
   ```

---

## Testing & Verification

```bash
# TypeScript & ESLint
npx tsc --noEmit
npm run lint

# Production build (37 routes)
npm run build

# Unit tests (14/14 checks)
node --test scripts/test-dispatch.mjs scripts/test-escrow.mjs
npx -y tsx --test scripts/verify-mediflow.mts
```

---

## Security & Disclosures

- All 29 private API endpoints enforce Firebase Auth (`401`) and role/ownership checks (`403` / `patientUid` scoping).
- Response headers include `Content-Security-Policy`, `Strict-Transport-Security`, `X-Content-Type-Options`, and `X-Frame-Options`.
- Razorpay signatures are verified with `crypto.timingSafeEqual` (HMAC-SHA256).
- **Important disclosure:** Payments run in Razorpay test mode and are **not held in escrow**; 3-stage releases are auditable workflow records; generated receipts are labeled `SAMPLE-DEMO-...` and are **not valid for tax claims**.
- All AI clinical outputs are assistive and human-in-the-loop — never autonomous medical diagnoses.

---

## License

Built for hackathon demonstration by the MediTrust / CareProof team.
