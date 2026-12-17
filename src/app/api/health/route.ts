import { NextResponse } from "next/server";

export async function GET() {
  const services = {
    firebaseAdmin: Boolean(process.env.FIREBASE_SERVICE_ACCOUNT?.trim()),
    pinataIpfs: Boolean(process.env.PINATA_JWT?.trim()),
    geminiAi: Boolean(process.env.GEMINI_API_KEY?.trim()),
    razorpay: Boolean(process.env.RAZORPAY_KEY_ID?.trim() && process.env.RAZORPAY_KEY_SECRET?.trim()),
    resendEmail: Boolean(process.env.RESEND_API_KEY?.trim()),
  };

  return NextResponse.json({
    status: "ok",
    timestamp: new Date().toISOString(),
    services,
  });
}
