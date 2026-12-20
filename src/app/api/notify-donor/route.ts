import { NextResponse } from 'next/server';
import { adminDb, requireUser } from '@/lib/server';
import { isSesConfigured, sendSesEmail } from '@/lib/aws';

export async function POST(request: Request) {
  const user = await requireUser(request);
  if (user instanceof NextResponse) return user;
  try {
    const parsed = await request.json().catch(() => null);
    if (!parsed || typeof parsed !== 'object') {
      return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 });
    }
    const { receiptId } = parsed as { receiptId?: string };
    const cleanReceiptId = typeof receiptId === 'string' ? receiptId.trim() : '';
    if (!cleanReceiptId) {
      return NextResponse.json({ error: 'Missing required receiptId.' }, { status: 400 });
    }
    const receipt = (await adminDb().collection('receipts').doc(cleanReceiptId).get()).data();
    const donorEmail = user.email;
    if (!receipt || receipt.donorUid !== user.uid || !donorEmail) {
      return NextResponse.json({ error: 'Receipt not found.' }, { status: 404 });
    }
    const esc = (v: unknown) => String(v ?? '').replace(/[<>&"]/g, (c) => `&#${c.charCodeAt(0)};`);
    const appOrigin = (
      process.env.NEXT_PUBLIC_APP_URL ||
      request.headers.get('origin') ||
      new URL(request.url).origin
    ).replace(/\/$/, '');
    const receiptUrl = `${appOrigin}/verify/${encodeURIComponent(String(receiptId || ''))}`;
    const donateAgainUrl = `${appOrigin}/dashboard`;
    const { amountInr, txHash, taxExemptionCode, paymentMethod } = receipt;
    const donorName = esc(receipt.donorName);
    const patientName = esc(receipt.patientName);
    const hospitalName = esc(receipt.hospitalName);

    const thankYouMessage = `May your kindness return to you multiplied with good health, peace, and endless blessings. Thank you from the bottom of our hearts, ${donorName || 'Dear Supporter'}, for your generous gift of ₹${Number(
      amountInr
    ).toLocaleString()} toward ${patientName || 'a patient'}'s care at ${
      hospitalName || 'our partner hospital'
    }. Your compassion brings hope and healing—we are deeply grateful to have you with us on this mission to save more lives.`;

    const htmlBody = `
      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 560px; margin: 0 auto; padding: 24px; color: #0E1C31; border: 1px solid #E2E8F0; border-radius: 12px;">
        <div style="border-bottom: 1px solid #E2E8F0; padding-bottom: 16px; margin-bottom: 20px;">
          <strong style="font-size: 18px; color: #0A8571;">CareProof</strong>
          <div style="font-size: 12px; color: #64748B; margin-top: 4px;">Heartfelt Gratitude &amp; Donation Receipt (not for tax claims)</div>
        </div>
        <h2 style="font-size: 18px; margin: 0 0 12px; color: #0E1C31;">Blessings &amp; heartfelt thanks, ${donorName || 'Dear Supporter'}!</h2>
        <p style="font-size: 14px; line-height: 1.7; color: #334155;">${thankYouMessage}</p>
        <div style="background: #F0FDFA; border: 1px solid #CCFBF1; border-radius: 8px; padding: 14px 16px; margin: 16px 0; font-size: 13px; color: #076B5B;">
          Your generosity today lights the path to recovery for ${patientName || 'a patient in need'}. Whenever your heart moves you to give again, our community and patients will always be blessed by your support.
        </div>
        <div style="background: #F8FAFC; border: 1px solid #E2E8F0; border-radius: 8px; padding: 16px; margin: 20px 0; font-size: 13px;">
          <div><strong>Receipt ID:</strong> ${esc(receiptId || 'N/A')}</div>
          <div><strong>Sample Code:</strong> ${esc(taxExemptionCode || 'N/A')}</div>
          <div><strong>Amount:</strong> ₹${Number(amountInr).toLocaleString()} (${esc((paymentMethod || 'upi').toUpperCase())})</div>
          <div><strong>Patient:</strong> ${patientName || 'Verified Patient'}</div>
          <div><strong>Hospital:</strong> ${hospitalName || 'Partner Hospital'}</div>
          <div style="word-break: break-all;"><strong>Payment Reference:</strong> ${esc(txHash || 'N/A')}</div>
        </div>
        <div style="margin: 24px 0 20px; text-align: center;">
          <a href="${esc(donateAgainUrl)}" style="display: inline-block; background: #0A8571; color: #FFFFFF; text-decoration: none; font-size: 13px; font-weight: 600; padding: 12px 20px; border-radius: 8px; margin: 4px;">
            Continue Spreading Hope &rarr;
          </a>
          <a href="${esc(receiptUrl)}" style="display: inline-block; background: #F1F5F9; color: #0E1C31; border: 1px solid #CBD5E1; text-decoration: none; font-size: 13px; font-weight: 600; padding: 11px 18px; border-radius: 8px; margin: 4px;">
            View Sample Receipt &rarr;
          </a>
        </div>
        <p style="font-size: 12px; color: #64748B; margin-top: 20px;">
          With warmest blessings &amp; gratitude,<br/>
          <strong style="color: #0A8571;">Team CareProof</strong>
        </p>
      </div>
    `;

    let emailStatus: 'sent' | 'logged_only' | 'failed' = 'logged_only';
    let providerResponse = 'No external email provider configured; thank-you message & receipt logged to Firestore.';

    const resendApiKey = process.env.RESEND_API_KEY;
    const fromEmail = process.env.RESEND_FROM_EMAIL || 'CareProof <onboarding@resend.dev>';
    const webhookUrl = process.env.EMAIL_WEBHOOK_URL;

    const subject = `Thank you for your ₹${Number(amountInr).toLocaleString()} contribution — CareProof Receipt ${receiptId || ''}`;

    if (isSesConfigured()) {
      try {
        const sesRes = await sendSesEmail({ to: donorEmail, subject, html: htmlBody });
        emailStatus = 'sent';
        providerResponse = `Delivered via Amazon SES (MessageId: ${sesRes.messageId || 'ok'}).`;
      } catch (err) {
        console.warn('Amazon SES send failed, falling back to Resend/webhook:', err);
      }
    }

    if (emailStatus !== 'sent' && resendApiKey) {
      try {
        const res = await fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${resendApiKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            from: fromEmail,
            to: [donorEmail],
            subject,
            html: htmlBody,
          }),
        });
        if (res.ok) {
          emailStatus = 'sent';
          providerResponse = 'Delivered via Resend API.';
        } else {
          emailStatus = 'failed';
          providerResponse = await res.text();
        }
      } catch (err) {
        console.error('Resend request failed:', err);
        emailStatus = 'failed';
        providerResponse = 'Email delivery provider request failed.';
      }
    } else if (emailStatus !== 'sent' && webhookUrl) {
      try {
        const res = await fetch(webhookUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            to: donorEmail,
            donorName,
            amountInr,
            patientName,
            hospitalName,
            receiptId,
            txHash,
            taxExemptionCode,
            thankYouMessage,
            html: htmlBody,
          }),
        });
        if (res.ok) {
          emailStatus = 'sent';
          providerResponse = 'Delivered via Email Webhook.';
        } else {
          emailStatus = 'failed';
          providerResponse = await res.text();
        }
      } catch (err) {
        console.error('Email webhook request failed:', err);
        emailStatus = 'failed';
        providerResponse = 'Email webhook delivery failed.';
      }
    }

    try {
      await adminDb().collection('notifications').add({
        type: 'donor_thank_you',
        donorEmail,
        donorName: donorName || 'Supporter',
        amountInr: Number(amountInr),
        receiptId: receiptId || '',
        thankYouMessage,
        emailStatus,
        providerResponse,
        timestamp: new Date().toISOString(),
      });
    } catch (fsErr) {
      console.warn('Could not persist notification log to Firestore:', fsErr);
    }

    return NextResponse.json({
      success: true,
      emailStatus,
      thankYouMessage,
      providerResponse,
    });
  } catch (err: unknown) {
    console.error('Notification automation failed:', err);
    return NextResponse.json({ error: 'Notification automation failed.' }, { status: 500 });
  }
}
