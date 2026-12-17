import { NextResponse } from 'next/server';
import { adminDb, requireUser } from '@/lib/server';
import { TRANCHES, trancheAmount } from '@/lib/escrow';
import { POST as notifyDonors } from '@/app/api/milestone-notify/route';

// Records the release in Firestore. It does not move money through a bank or payment provider.
export async function POST(request: Request) {
  const user = await requireUser(request, { staff: true });
  if (user instanceof NextResponse) return user;

  const { campaignId, tranche } = (await request.json().catch(() => null)) ?? {};
  if (typeof campaignId !== 'string' || !campaignId || campaignId.includes('/') || ![1, 2, 3].includes(tranche)) {
    return NextResponse.json({ error: 'A campaignId and a tranche of 1, 2 or 3 are required.' }, { status: 400 });
  }

  try {
    const db = adminDb();
    const ref = db.collection('campaigns').doc(campaignId);
    const result = await db.runTransaction(async (tx) => {
      const c = (await tx.get(ref)).data();
      if (!c) return { error: 'Campaign not found.' };
      if (!c.isHospitalVerified || c.isFlagged) return { error: 'Only verified, unflagged campaigns can be released.' };
      if (tranche !== (c.releasedTranches ?? 0) + 1) return { error: 'Tranche already released or out of order.' };

      const released = c.releasedAmount ?? 0;
      const amount = trancheAmount(c.raisedAmount ?? 0, released, tranche);
      if (amount <= 0) return { error: 'No funds available to release.' };

      tx.update(ref, { releasedTranches: tranche, releasedAmount: released + amount });
      tx.create(db.collection('logs').doc(), {
        type: 'verification',
        message: `Tranche ${tranche} (${TRANCHES[tranche - 1]}%, ₹${amount.toLocaleString('en-IN')}) released for '${c.title}' by ${user.email ?? user.uid}.`,
        timestamp: new Date().toISOString(),
      });
      return { amount, campaign: c };
    });

    if ('error' in result) return NextResponse.json({ error: result.error }, { status: 409 });

    // The release is already recorded, so a failed donor email must not fail the request.
    try {
      const { patientName, hospitalName, disease } = result.campaign;
      await notifyDonors(
        new Request(request.url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: request.headers.get('authorization')! },
          body: JSON.stringify({ campaignId, step: tranche - 1, patientName, hospitalName, disease }),
        }),
      );
    } catch (err) {
      console.error('Donor notification failed:', err);
    }

    return NextResponse.json({ success: true, tranche, amount: result.amount });
  } catch (err) {
    console.error('Escrow release failed:', err);
    return NextResponse.json({ error: 'Release failed. Please try again.' }, { status: 500 });
  }
}
