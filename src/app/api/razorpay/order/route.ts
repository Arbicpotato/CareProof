import { NextResponse } from 'next/server';
import { adminDb, requireUser } from '@/lib/server';

export async function POST(request: Request) {
  // Guests may donate without an account; a token that is sent must still be valid.
  const user = request.headers.get('authorization') ? await requireUser(request) : { uid: '', email: '' };
  if (user instanceof NextResponse) return user;
  try {
    const { amountInr, campaignId, donorName } = await request.json();

    const amountPaise = Math.round(Number(amountInr) * 100);
    if (!Number.isFinite(amountPaise) || amountPaise < 100) {
      return NextResponse.json({ error: 'Minimum donation amount is ₹1 (100 paise).' }, { status: 400 });
    }

    if (!campaignId || !(await adminDb().collection('campaigns').doc(campaignId).get()).exists) {
      return NextResponse.json({ error: 'Campaign not found.' }, { status: 404 });
    }

    const keyId = process.env.RAZORPAY_KEY_ID || process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID;
    const keySecret = process.env.RAZORPAY_KEY_SECRET;

    if (!keyId || !keySecret) {
      return NextResponse.json(
        {
          configured: false,
          error: 'Razorpay API keys (RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET) are not configured in .env.local.',
        },
        { status: 503 }
      );
    }

    const authHeader = Buffer.from(`${keyId}:${keySecret}`).toString('base64');

    const response = await fetch('https://api.razorpay.com/v1/orders', {
      method: 'POST',
      headers: {
        Authorization: `Basic ${authHeader}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        amount: amountPaise,
        currency: 'INR',
        receipt: `mt_${(campaignId || 'case').slice(0, 12)}_${Date.now()}`,
        notes: {
          campaignId: campaignId || '',
          donorName: donorName || 'Supporter',
          donorUid: user.uid,
          donorEmail: user.email || '',
        },
      }),
    });

    const data = await response.json();
    if (!response.ok) {
      return NextResponse.json(
        { error: data?.error?.description || 'Failed to create Razorpay order.' },
        { status: response.status }
      );
    }

    return NextResponse.json({
      configured: true,
      orderId: data.id,
      amount: data.amount,
      currency: data.currency,
      keyId,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Razorpay order creation failed.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
