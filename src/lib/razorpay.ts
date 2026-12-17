import { recordDonation } from './donations';
import { INR_TO_ETH_RATE } from './rates';

/** Reads amount and campaign from Razorpay itself, never from the browser. */
export async function recordRazorpayPayment(paymentId: string) {
  const auth = Buffer.from(`${process.env.RAZORPAY_KEY_ID || process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID}:${process.env.RAZORPAY_KEY_SECRET}`).toString('base64');
  const get = async (path: string) => {
    const res = await fetch(`https://api.razorpay.com/v1/${path}`, { headers: { Authorization: `Basic ${auth}` } });
    if (!res.ok) throw new Error('Could not confirm the payment with Razorpay.');
    return res.json();
  };
  const payment = await get(`payments/${encodeURIComponent(paymentId)}`);
  if (payment.status !== 'captured') throw new Error('Payment is not captured yet.');
  const { notes } = await get(`orders/${encodeURIComponent(payment.order_id)}`);
  const amountInr = payment.amount / 100;
  return recordDonation({
    paymentRef: payment.id,
    campaignId: notes.campaignId,
    amountInr,
    amountEth: `${(amountInr / INR_TO_ETH_RATE).toFixed(4)} ETH`,
    method: 'upi',
    donorUid: notes.donorUid,
    donorName: notes.donorName,
    donorEmail: notes.donorEmail,
  });
}
