import { NextResponse } from 'next/server';
import crypto from 'crypto';
import { recordRazorpayPayment } from '@/lib/razorpay';

function safeSignatureEqual(expectedHex: string, actualHex: string | null): boolean {
  if (!actualHex) return false;
  const a = Buffer.from(expectedHex, 'utf8');
  const b = Buffer.from(actualHex, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

// Records payments even if the donor closes the tab. Subscribe it to `payment.captured`.
export async function POST(request: Request) {
  const secret = process.env.RAZORPAY_WEBHOOK_SECRET;
  if (!secret) return NextResponse.json({ error: 'Webhook not configured.' }, { status: 503 });
  const body = await request.text();
  const expected = crypto.createHmac('sha256', secret).update(body).digest('hex');
  if (!safeSignatureEqual(expected, request.headers.get('x-razorpay-signature'))) {
    return NextResponse.json({ error: 'Invalid signature.' }, { status: 400 });
  }

  let event: { event?: string; payload?: { payment?: { entity?: { id?: string } } } };
  try {
    event = JSON.parse(body);
  } catch {
    return NextResponse.json({ error: 'Invalid JSON webhook payload.' }, { status: 400 });
  }

  try {
    if (event.event === 'payment.captured') {
      const paymentId = event.payload?.payment?.entity?.id;
      if (!paymentId) {
        return NextResponse.json({ error: 'Missing payment entity id.' }, { status: 400 });
      }
      await recordRazorpayPayment(paymentId);
    }
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error('Razorpay webhook processing failed:', err);
    return NextResponse.json({ error: 'Webhook processing failed.' }, { status: 500 });
  }
}
