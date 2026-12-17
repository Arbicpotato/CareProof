import { NextResponse } from 'next/server';
import crypto from 'crypto';
import { requireUser } from '@/lib/server';
import { recordRazorpayPayment } from '@/lib/razorpay';

export async function POST(request: Request) {
  const user = await requireUser(request);
  if (user instanceof NextResponse) return user;
  try {
    const { razorpay_order_id, razorpay_payment_id, razorpay_signature } = await request.json();
    const keySecret = process.env.RAZORPAY_KEY_SECRET;
    if (!keySecret) {
      return NextResponse.json({ error: 'RAZORPAY_KEY_SECRET is not configured.' }, { status: 503 });
    }
    const expected = crypto.createHmac('sha256', keySecret).update(`${razorpay_order_id}|${razorpay_payment_id}`).digest('hex');
    if (expected !== razorpay_signature) {
      return NextResponse.json({ verified: false, error: 'Invalid payment signature.' }, { status: 400 });
    }
    return NextResponse.json({ verified: true, receipt: await recordRazorpayPayment(razorpay_payment_id) });
  } catch (err) {
    console.error('Payment verification failed:', err);
    return NextResponse.json({ error: err instanceof Error ? err.message : 'Verification failed.' }, { status: 500 });
  }
}
