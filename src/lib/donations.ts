import { createHash, randomInt } from 'crypto';
import { adminDb } from './server';
import { sendGoalReachedCelebration, type GoalCelebrationPayload } from './goalCelebration';

export interface Payment {
  paymentRef: string; // Razorpay payment id
  campaignId: string;
  amountInr: number;
  method: 'upi';
  donorUid: string;
  donorName: string;
  donorEmail: string;
}

/** The only place money is recorded. Safe to call twice for the same payment. */
export async function recordDonation(p: Payment) {
  const db = adminDb();
  const year = new Date().getFullYear();
  const receiptId = `RCP-${year}-${createHash('sha256').update(p.paymentRef.toLowerCase()).digest('hex').slice(0, 20)}`;
  const receiptRef = db.collection('receipts').doc(receiptId);
  const campaignRef = db.collection('campaigns').doc(p.campaignId);

  let celebrationPayload: GoalCelebrationPayload | null = null;

  const receipt = await db.runTransaction(async (tx) => {
    celebrationPayload = null;
    const existing = await tx.get(receiptRef);
    if (existing.exists) return existing.data()!;
    const campaign = (await tx.get(campaignRef)).data();
    if (!campaign) throw new Error('Campaign not found.');

    const disease = String(campaign.disease || '').toLowerCase();
    const pools = (await tx.get(db.collection('csr_pools').where('active', '==', true))).docs;
    const pool = pools.find((d) => {
      const focus = String(d.data().focusDisease || '').toLowerCase();
      return d.data().remainingBudget > 0 && (focus === 'all' || focus.includes(disease) || disease.includes(focus));
    });
    const matched = pool
      ? Math.min(pool.data().remainingBudget, Math.round(p.amountInr * pool.data().matchRatio))
      : 0;

    const timestamp = new Date().toISOString();
    const receipt = {
      receiptId,
      donorUid: p.donorUid,
      txHash: p.paymentRef,
      campaignId: p.campaignId,
      patientName: campaign.patientName,
      patientId: `MRN-${p.campaignId.slice(0, 6).toUpperCase()}`,
      donorName: p.donorName,
      hospitalName: campaign.hospitalName,
      hospitalBillingId: `HOSP-${String(campaign.hospitalName).slice(0, 4).toUpperCase()}-NODE`,
      disease: campaign.disease,
      icdCode: campaign.icdCode || 'ICD-10 General',
      amountInr: p.amountInr,
      paymentMethod: p.method,
      taxExemptionCode: `SAMPLE-DEMO-${year}-${randomInt(100, 1000)}`,
      timestamp,
      qrChecksum: `VERIFIED-${p.paymentRef}`,
      breakdown: { hospitalDepositPercent: 60, surgicalSuppliesPercent: 20, postOpCarePercent: 20 },
    };

    const prevRaised = campaign.raisedAmount || 0;
    const nextRaised = prevRaised + p.amountInr + matched;
    const targetAmount = campaign.targetAmount || 0;
    const goalJustReached =
      targetAmount > 0 && prevRaised < targetAmount && nextRaised >= targetAmount && !campaign.goalReachedNotified;

    tx.set(receiptRef, receipt);
    tx.update(campaignRef, {
      raisedAmount: nextRaised,
      ...(goalJustReached ? { goalReachedNotified: true } : {}),
    });
    if (pool && matched) tx.update(pool.ref, { remainingBudget: pool.data().remainingBudget - matched });
    const donor = { name: p.donorName, amount: p.amountInr, campaignId: p.campaignId, campaignTitle: campaign.title, timestamp };
    tx.set(db.collection('donors').doc(receiptId), donor);
    // Emails are kept apart: `donors` is public.
    tx.set(db.collection('donor_contacts').doc(receiptId), { ...donor, email: p.donorEmail });
    tx.set(db.collection('logs').doc(receiptId), {
      type: 'donation',
      message: `${p.donorName} donated ₹${p.amountInr.toLocaleString()} to ${campaign.patientName}${matched ? ` (+₹${matched.toLocaleString()} CSR match)` : ''}.`,
      timestamp,
    });

    if (goalJustReached) {
      celebrationPayload = {
        campaignId: p.campaignId,
        title: campaign.title || 'Medical Appeal',
        patientName: campaign.patientName || 'Patient',
        patientEmail: typeof campaign.patientEmail === 'string' ? campaign.patientEmail : '',
        hospitalName: campaign.hospitalName || 'Partner Hospital',
        disease: campaign.disease || 'Medical Care',
        targetAmount,
        raisedAmount: nextRaised,
      };
    }

    return receipt;
  });

  if (celebrationPayload) {
    await sendGoalReachedCelebration(celebrationPayload).catch((err) => {
      console.warn('Goal celebration email error:', err);
    });
  }

  return receipt;
}
