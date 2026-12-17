import { NextResponse } from 'next/server';
import crypto from 'crypto';
import { recordRazorpayPayment } from '@/lib/razorpay';

// Records payments even if the donor closes the tab. Subscribe it to `payment.captured`.
export async function POST(request: Request) {
  const secret = process.env.RAZORPAY_WEBHOOK_SECRET;
  if (!secret) return NextResponse.json({ error: 'Webhook not configured.' }, { status: 503 });
  const body = await request.text();
  const expected = crypto.createHmac('sha256', secret).update(body).digest('hex');
  if (request.headers.get('x-razorpay-signature') !== expected) {
    return NextResponse.json({ error: 'Invalid signature.' }, { status: 400 });
  }
  const event = JSON.parse(body);
  if (event.event === 'payment.captured') await recordRazorpayPayment(event.payload.payment.entity.id);
  return NextResponse.json({ ok: true });
}
