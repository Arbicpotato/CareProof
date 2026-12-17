import { NextResponse } from 'next/server';
import { adminDb, requireUser } from '@/lib/server';

const MILESTONE_LABELS: Record<number, { title: string; percent: number; summary: string }> = {
  0: {
    title: 'Admission Deposit',
    percent: 30,
    summary: 'Patient has been admitted and initial clinical intake & ICU stabilization deposit has been settled to the hospital.',
  },
  1: {
    title: 'Surgical Execution',
    percent: 40,
    summary: 'The primary surgical/medical procedure has been executed and verified by the treating hospital team.',
  },
  2: {
    title: 'Post-Op Settlement',
    percent: 30,
    summary: 'Post-operative recovery is complete and final hospital discharge settlement has been cleared.',
  },
};

export async function POST(request: Request) {
  const user = await requireUser(request, { staff: true });
  if (user instanceof NextResponse) return user;
  try {
    const {
      campaignId,
      step,
      txHash,
      patientName,
      hospitalName,
      disease,
      customStatus,
    } = await request.json();

    if (!campaignId) {
      return NextResponse.json({ error: 'campaignId is required.' }, { status: 400 });
    }

    const milestoneInfo =
      typeof step === 'number' && MILESTONE_LABELS[step]
        ? MILESTONE_LABELS[step]
        : {
            title: customStatus || 'Clinical Progress Update',
            percent: 100,
            summary: `Hospital partner updated clinical status to "${customStatus || 'Updated'}".`,
          };

    // Query all donors who funded this campaign
    const donorsSnap = await adminDb().collection('donor_contacts').where('campaignId', '==', campaignId).get();

    const donorMap = new Map<string, { name: string; email: string; totalAmount: number }>();
    donorsSnap.forEach((docSnap) => {
      const d = docSnap.data() as { name?: string; email?: string; amount?: number };
      const email = (d.email || '').trim().toLowerCase();
      if (!email) return;
      const existing = donorMap.get(email);
      if (existing) {
        existing.totalAmount += Number(d.amount || 0);
      } else {
        donorMap.set(email, {
          name: d.name || 'Supporter',
          email,
          totalAmount: Number(d.amount || 0),
        });
      }
    });

    const recipients = Array.from(donorMap.values());
    const resendApiKey = process.env.RESEND_API_KEY;
    const fromEmail = process.env.RESEND_FROM_EMAIL || 'MediTrust Escrow <onboarding@resend.dev>';
    const webhookUrl = process.env.EMAIL_WEBHOOK_URL;

    let emailsSent = 0;
    const deliveryResults: { email: string; status: string }[] = [];

    for (const recipient of recipients) {
      const thankYouNote = `Thank you, ${recipient.name}, for your ₹${recipient.totalAmount.toLocaleString()} contribution toward ${
        patientName || 'this patient'
      }'s care. Because of your support, ${hospitalName || 'the partner hospital'} has just signed off on Milestone ${
        typeof step === 'number' ? step + 1 : ''
      }: ${milestoneInfo.title} (${milestoneInfo.percent}%).`;

      const htmlBody = `
        <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 560px; margin: 0 auto; padding: 24px; color: #0F172A; border: 1px solid #E2E8F0; border-radius: 12px;">
          <div style="border-bottom: 1px solid #E2E8F0; padding-bottom: 16px; margin-bottom: 20px;">
            <strong style="font-size: 18px; color: #0F766E;">MediTrust Clinical Progress Update</strong>
            <div style="font-size: 12px; color: #64748B; margin-top: 4px;">Milestone ${
              typeof step === 'number' ? `0${step + 1}` : ''
            } Signed by ${hospitalName || 'Partner Hospital'}</div>
          </div>
          <h2 style="font-size: 17px; margin: 0 0 12px;">${milestoneInfo.title} (${milestoneInfo.percent}% Tranche Released)</h2>
          <p style="font-size: 14px; line-height: 1.6; color: #334155;">${thankYouNote}</p>
          <div style="background: #F0FDFA; border: 1px solid #CCFBF1; border-radius: 8px; padding: 14px; margin: 18px 0; font-size: 13px; color: #115E59;">
            <strong>Clinical Update:</strong> ${milestoneInfo.summary}
          </div>
          <div style="background: #F8FAFC; border: 1px solid #E2E8F0; border-radius: 8px; padding: 14px; font-size: 12px; color: #475569;">
            <div><strong>Patient:</strong> ${patientName || 'Verified Patient'} (${disease || 'Clinical Care'})</div>
            <div><strong>Hospital:</strong> ${hospitalName || 'Partner Hospital'}</div>
            ${txHash ? `<div style="word-break: break-all;"><strong>Escrow Tx Hash:</strong> ${txHash}</div>` : ''}
          </div>
          <p style="font-size: 12px; color: #64748B; margin-top: 20px;">
            Thank you for making verified healthcare possible.
          </p>
        </div>
      `;

      let status = 'logged_only';
      if (resendApiKey) {
        try {
          const res = await fetch('https://api.resend.com/emails', {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${resendApiKey}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              from: fromEmail,
              to: [recipient.email],
              subject: `Clinical Update: ${milestoneInfo.title} completed for ${patientName || 'Patient'}`,
              html: htmlBody,
            }),
          });
          if (res.ok) {
            status = 'sent';
            emailsSent++;
          } else {
            status = 'failed';
          }
        } catch {
          status = 'failed';
        }
      } else if (webhookUrl) {
        try {
          const res = await fetch(webhookUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              type: 'milestone_update',
              to: recipient.email,
              donorName: recipient.name,
              patientName,
              hospitalName,
              disease,
              milestoneTitle: milestoneInfo.title,
              milestonePercent: milestoneInfo.percent,
              thankYouNote,
              txHash,
              html: htmlBody,
            }),
          });
          if (res.ok) {
            status = 'sent';
            emailsSent++;
          } else {
            status = 'failed';
          }
        } catch {
          status = 'failed';
        }
      }

      deliveryResults.push({ email: recipient.email, status });

      await adminDb().collection('notifications').add({
        type: 'milestone_update',
        campaignId,
        donorEmail: recipient.email,
        donorName: recipient.name,
        milestoneTitle: milestoneInfo.title,
        milestonePercent: milestoneInfo.percent,
        thankYouMessage: thankYouNote,
        emailStatus: status,
        txHash: txHash || '',
        timestamp: new Date().toISOString(),
      }).catch(() => null);
    }

    await adminDb().collection('logs').add({
      type: 'verification',
      message: `MILESTONE DONOR UPDATE: ${milestoneInfo.title} (${milestoneInfo.percent}%) signed for ${
        patientName || 'Patient'
      }. Notified ${recipients.length} donor(s) (${emailsSent} email(s) delivered).`,
      timestamp: new Date().toISOString(),
    }).catch(() => null);

    return NextResponse.json({
      success: true,
      milestoneTitle: milestoneInfo.title,
      notifiedCount: recipients.length,
      emailsSent,
      deliveryResults,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Milestone donor notification failed.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
