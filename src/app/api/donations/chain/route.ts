import { NextResponse } from 'next/server';
import { formatEther } from 'viem';
import { adminDb, requireUser } from '@/lib/server';
import { readTx } from '@/lib/chain';
import { recordDonation } from '@/lib/donations';
import { INR_TO_ETH_RATE } from '@/lib/rates';

export async function POST(request: Request) {
  const user = await requireUser(request);
  if (user instanceof NextResponse) return user;
  try {
    const { txHash, campaignId, donorName, donorEmail } = await request.json();
    const chainId = (await adminDb().collection('campaigns').doc(campaignId).get()).data()?.chainCampaignId;
    // shortcut: the first signed-in caller claims the receipt, require a wallet signature before real funds.
    const event = (await readTx(txHash)).events.find((e) => e.eventName === 'DonationReceived');
    if (event?.eventName !== 'DonationReceived' || Number(event.args.campaignId) !== chainId) {
      return NextResponse.json({ error: 'No matching donation in that transaction.' }, { status: 400 });
    }
    const eth = Number(formatEther(event.args.amount));
    const receipt = await recordDonation({
      paymentRef: txHash,
      campaignId,
      amountInr: Math.round(eth * INR_TO_ETH_RATE),
      amountEth: `${eth.toFixed(4)} ETH`,
      method: 'blockchain',
      donorUid: user.uid,
      donorName: donorName || 'Supporter',
      donorEmail: donorEmail || user.email || '',
    });
    return NextResponse.json({ receipt });
  } catch (err) {
    console.error('On-chain donation record failed:', err);
    return NextResponse.json({ error: 'Could not confirm that transaction.' }, { status: 500 });
  }
}
