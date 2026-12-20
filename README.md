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

## Local AWS storage demo (LocalStack)

The document upload API can keep its existing Pinata/IPFS upload and also write a copy to S3. Run LocalStack locally to try this without an AWS account:

1. Start LocalStack and create the bucket:
   ```powershell
   docker compose up -d localstack
   docker exec careproof-localstack awslocal s3 mb s3://careproof-uploads
   ```
2. Add these local-only values to `.env.local`:
   ```dotenv
   AWS_REGION=us-east-1
   AWS_ACCESS_KEY_ID=test
   AWS_SECRET_ACCESS_KEY=test
   AWS_S3_ENDPOINT=http://localhost:4566
   AWS_S3_BUCKET=careproof-uploads
   ```
3. Run `npm run dev`, then upload a test document in the Patient Appeal flow. The UI shows the returned S3 object key when the copy succeeds.
4. Verify the object:
   ```powershell
   docker exec careproof-localstack awslocal s3 ls s3://careproof-uploads --recursive
   ```

S3 copying is enabled when `AWS_S3_BUCKET` is configured; without it, uploads retain their existing IPFS-only behavior. Use only dummy documents with this local demo, not real patient information. For a real AWS S3 bucket, omit `AWS_S3_ENDPOINT` and configure AWS credentials using an appropriate runtime role or credential provider.
