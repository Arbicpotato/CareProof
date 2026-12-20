import { NextResponse } from 'next/server';
import { adminDb, requireUser } from '@/lib/server';
import { isSesConfigured, sendSesEmail } from '@/lib/aws';

const MILESTONE_LABELS: Record<number, { title: string; percent: number; summary: string }> = {
  0: {
    title: 'Admission Deposit',
    percent: 30,
    summary: 'Patient has been admitted and initial clinical intake & ICU stabilization deposit release has been recorded.',
  },
  1: {
    title: 'Surgical Execution',
    percent: 40,
    summary: 'The primary surgical/medical procedure has been executed and verified by the treating hospital team.',
  },
  2: {
    title: 'Post-Op & Discharge',
    percent: 30,
    summary: 'Post-operative recovery is complete and the final release has been recorded.',
  },
};

export async function POST(request: Request) {
  const user = await requireUser(request, { staff: true });
  if (user instanceof NextResponse) return user;
  try {
    const parsed = await request.json().catch(() => null);
    if (!parsed || typeof parsed !== 'object') {
      return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 });
    }
    const {
      campaignId,
      step,
      txHash,
      patientName,
      hospitalName,
      disease,
      customStatus,
    } = parsed as {
      campaignId?: string;
      step?: number;
      txHash?: string;
      patientName?: string;
      hospitalName?: string;
      disease?: string;
      customStatus?: string;
    };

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
    const fromEmail = process.env.RESEND_FROM_EMAIL || 'MediTrust <onboarding@resend.dev>';
    const webhookUrl = process.env.EMAIL_WEBHOOK_URL;

    let emailsSent = 0;
    const deliveryResults: { email: string; status: string }[] = [];

    const esc = (v: unknown) => String(v ?? '').replace(/[<>&"]/g, (c) => `&#${c.charCodeAt(0)};`);
    const safePatient = esc(patientName || 'this patient');
    const safeHospital = esc(hospitalName || 'the partner hospital');
    const safeDisease = esc(disease || 'Clinical Care');
    const safeTxHash = esc(txHash || '');

    for (const recipient of recipients) {
      const safeRecipientName = esc(recipient.name);
      const thankYouNote = `Blessings and heartfelt thanks, ${safeRecipientName}! Your ₹${recipient.totalAmount.toLocaleString()} gift just helped unlock ${safePatient}'s ${milestoneInfo.title} (${milestoneInfo.percent}% Tranche Released) at ${safeHospital}. Because of your compassion, real healing is happening right now.`;

      const htmlBody = `
        <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 560px; margin: 0 auto; padding: 24px; color: #0F172A; border: 1px solid #E2E8F0; border-radius: 12px;">
          <div style="border-bottom: 1px solid #E2E8F0; padding-bottom: 16px; margin-bottom: 20px;">
            <strong style="font-size: 18px; color: #0F766E;">MediTrust Impact Update</strong>
            <div style="font-size: 12px; color: #64748B; margin-top: 4px;">Tranche ${
              typeof step === 'number' ? `0${step + 1}` : ''
            } Verified by ${safeHospital}</div>
          </div>
          <h2 style="font-size: 17px; margin: 0 0 12px;">Your ₹${recipient.totalAmount.toLocaleString()} gift unlocked ${safePatient}&rsquo;s ${esc(milestoneInfo.title)}!</h2>
          <p style="font-size: 14px; line-height: 1.65; color: #334155;">${thankYouNote}</p>
          <div style="background: #F0FDFA; border: 1px solid #CCFBF1; border-radius: 8px; padding: 14px; margin: 18px 0; font-size: 13px; color: #115E59;">
            <strong>Clinical Update:</strong> ${esc(milestoneInfo.summary)}
          </div>
          <div style="background: #F8FAFC; border: 1px solid #E2E8F0; border-radius: 8px; padding: 14px; font-size: 12px; color: #475569;">
            <div><strong>Patient:</strong> ${safePatient} (${safeDisease})</div>
            <div><strong>Hospital:</strong> ${safeHospital}</div>
            <div><strong>Tranche Released:</strong> ${milestoneInfo.percent}% (${esc(milestoneInfo.title)})</div>
            ${safeTxHash ? `<div style="word-break: break-all;"><strong>Reference:</strong> ${safeTxHash}</div>` : ''}
          </div>
          <p style="font-size: 12px; color: #64748B; margin-top: 20px;">
            May your kindness return to you with health and blessings.<br/>
            <strong style="color: #0F766E;">Team MediTrust</strong>
          </p>
        </div>
      `;

      let status = 'logged_only';
      const subject = `Your ₹${recipient.totalAmount.toLocaleString()} gift unlocked ${milestoneInfo.title} for ${patientName || 'a patient'}`;

      if (isSesConfigured()) {
        try {
          await sendSesEmail({ to: recipient.email, subject, html: htmlBody });
          status = 'sent';
          emailsSent++;
        } catch (err) {
          console.warn('Amazon SES milestone send failed, trying Resend/webhook:', err);
        }
      }

      if (status !== 'sent' && resendApiKey) {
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
              subject,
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
      } else if (status !== 'sent' && webhookUrl) {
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
