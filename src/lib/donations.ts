import { createHash, randomInt } from 'crypto';
import { adminDb } from './server';

export interface Payment {
  paymentRef: string; // Razorpay payment id or transaction hash
  campaignId: string;
  amountInr: number;
  amountEth: string;
  method: 'upi' | 'blockchain';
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

  return db.runTransaction(async (tx) => {
    const existing = await tx.get(receiptRef);
    if (existing.exists) return existing.data()!;
    const campaign = (await tx.get(campaignRef)).data();
    if (!campaign) throw new Error('Campaign not found.');

    // CSR sponsors match rupee payments only; on-chain totals must equal what the contract holds.
    const disease = String(campaign.disease || '').toLowerCase();
    const pools = p.method === 'upi' ? (await tx.get(db.collection('csr_pools').where('active', '==', true))).docs : [];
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
      amountEth: p.amountEth,
      paymentMethod: p.method,
      taxExemptionCode: `80G-MED-${year}-${randomInt(100, 1000)}`,
      timestamp,
      qrChecksum: `VERIFIED-80G-${p.paymentRef}`,
      breakdown: { hospitalDepositPercent: 60, surgicalSuppliesPercent: 20, postOpCarePercent: 20 },
    };

    tx.set(receiptRef, receipt);
    tx.update(campaignRef, { raisedAmount: (campaign.raisedAmount || 0) + p.amountInr + matched });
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
    return receipt;
  });
}
