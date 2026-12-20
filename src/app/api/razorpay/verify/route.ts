import { NextResponse } from 'next/server';
import crypto from 'crypto';
import { recordRazorpayPayment } from '@/lib/razorpay';

function safeSignatureEqual(expectedHex: string, actualHex: string | undefined): boolean {
  if (typeof actualHex !== 'string' || !actualHex) return false;
  const a = Buffer.from(expectedHex, 'utf8');
  const b = Buffer.from(actualHex, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export async function POST(request: Request) {
  // No sign-in needed: the Razorpay signature below proves the payment, so guests can donate.
  try {
    const parsed = await request.json().catch(() => null);
    if (!parsed || typeof parsed !== 'object') {
      return NextResponse.json({ verified: false, error: 'Invalid JSON request body.' }, { status: 400 });
    }
    const { razorpay_order_id, razorpay_payment_id, razorpay_signature } = parsed as {
      razorpay_order_id?: string;
      razorpay_payment_id?: string;
      razorpay_signature?: string;
    };
    const keySecret = process.env.RAZORPAY_KEY_SECRET;
    if (!keySecret) {
      return NextResponse.json({ error: 'Payment gateway is not configured.' }, { status: 503 });
    }
    if (!razorpay_order_id || !razorpay_payment_id || !razorpay_signature) {
      return NextResponse.json({ verified: false, error: 'Missing required payment verification fields.' }, { status: 400 });
    }
    const expected = crypto.createHmac('sha256', keySecret).update(`${razorpay_order_id}|${razorpay_payment_id}`).digest('hex');
    if (!safeSignatureEqual(expected, razorpay_signature)) {
      return NextResponse.json({ verified: false, error: 'Invalid payment signature.' }, { status: 400 });
    }
    return NextResponse.json({ verified: true, receipt: await recordRazorpayPayment(razorpay_payment_id) });
  } catch (err) {
    console.error('Payment verification failed:', err);
    return NextResponse.json({ error: 'Could not verify payment. Please try again.' }, { status: 500 });
  }
}
