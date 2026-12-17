import { NextResponse } from 'next/server';
import { adminDb, requireUser } from '@/lib/server';
import { readTx } from '@/lib/chain';

export async function POST(request: Request) {
  const user = await requireUser(request, { staff: true });
  if (user instanceof NextResponse) return user;
  try {
    const { txHash, campaignId } = await request.json();
    const { events, fromOwner } = await readTx(txHash);
    const event = events.find((e) => e.eventName === 'CampaignCreated');
    if (!fromOwner || event?.eventName !== 'CampaignCreated') {
      return NextResponse.json({ error: 'Transaction did not create a campaign from the owner wallet.' }, { status: 400 });
    }
    const chainCampaignId = Number(event.args.campaignId);
    await adminDb().collection('campaigns').doc(campaignId).update({ chainCampaignId });
    return NextResponse.json({ chainCampaignId });
  } catch (err) {
    console.error('Chain campaign link failed:', err);
    return NextResponse.json({ error: 'Could not link the on-chain campaign.' }, { status: 500 });
  }
}
