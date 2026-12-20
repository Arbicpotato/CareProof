import { adminDb } from './server';

export interface GoalCelebrationPayload {
  campaignId: string;
  title: string;
  patientName: string;
  patientEmail?: string;
  hospitalName: string;
  disease: string;
  targetAmount: number;
  raisedAmount: number;
}

const esc = (v: unknown) => String(v ?? '').replace(/[<>&"]/g, (c) => `&#${c.charCodeAt(0)};`);

/** Sends a one-time 100%-funded celebration email to the patient and all campaign donors. */
export async function sendGoalReachedCelebration(payload: GoalCelebrationPayload) {
  const resendApiKey = process.env.RESEND_API_KEY;
  const fromEmail = process.env.RESEND_FROM_EMAIL || 'CareProof <onboarding@resend.dev>';
  const db = adminDb();

  const donorsSnap = await db.collection('donor_contacts').where('campaignId', '==', payload.campaignId).get();
  const recipients = new Map<string, { name: string; role: 'donor' | 'patient' }>();

  donorsSnap.forEach((docSnap) => {
    const d = docSnap.data() as { name?: string; email?: string };
    const email = (d.email || '').trim().toLowerCase();
    if (email) {
      recipients.set(email, { name: d.name || 'Supporter', role: 'donor' });
    }
  });

  const patientEmail = (payload.patientEmail || '').trim().toLowerCase();
  if (patientEmail) {
    recipients.set(patientEmail, { name: payload.patientName || 'Patient Family', role: 'patient' });
  }

  if (recipients.size === 0) return;

  const safePatient = esc(payload.patientName);
  const safeHospital = esc(payload.hospitalName);
  const safeDisease = esc(payload.disease);
  const safeTitle = esc(payload.title);
  let sentCount = 0;

  for (const [email, info] of recipients.entries()) {
    const safeName = esc(info.name);
    const intro =
      info.role === 'patient'
        ? `Wonderful news, ${safeName}! Your CareProof campaign "${safeTitle}" has reached 100% of its ₹${payload.targetAmount.toLocaleString()} goal (₹${payload.raisedAmount.toLocaleString()} raised) for care at ${safeHospital}.`
        : `Blessings and celebration, ${safeName}! Because of your generosity, "${safeTitle}" for ${safePatient} at ${safeHospital} has reached 100% of its ₹${payload.targetAmount.toLocaleString()} goal (₹${payload.raisedAmount.toLocaleString()} raised)!`;

    const html = `
      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 560px; margin: 0 auto; padding: 24px; color: #0E1C31; border: 1px solid #E2E8F0; border-radius: 12px;">
        <div style="border-bottom: 1px solid #E2E8F0; padding-bottom: 16px; margin-bottom: 20px;">
          <strong style="font-size: 18px; color: #0A8571;">CareProof Milestone Celebration</strong>
          <div style="font-size: 12px; color: #0FA38A; font-weight: 600; margin-top: 4px;">100% GOAL FUNDED</div>
        </div>
        <h2 style="font-size: 18px; margin: 0 0 12px;">${safePatient}&rsquo;s campaign is 100% funded!</h2>
        <p style="font-size: 14px; line-height: 1.65; color: #334155;">${intro}</p>
        <div style="background: #ECFDF5; border: 1px solid #A7F3D0; border-radius: 8px; padding: 14px 16px; margin: 18px 0; font-size: 13px; color: #065F46;">
          <div><strong>Campaign:</strong> ${safeTitle}</div>
          <div><strong>Diagnosis:</strong> ${safeDisease}</div>
          <div><strong>Hospital:</strong> ${safeHospital}</div>
          <div><strong>Total Raised:</strong> ₹${payload.raisedAmount.toLocaleString()} / ₹${payload.targetAmount.toLocaleString()}</div>
        </div>
        <p style="font-size: 12px; color: #64748B; margin-top: 20px;">
          With deepest gratitude and blessings,<br/>
          <strong style="color: #0A8571;">Team CareProof</strong>
        </p>
      </div>
    `;

    let status: 'sent' | 'logged_only' | 'failed' = 'logged_only';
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
            to: [email],
            subject: `100% Funded! ${payload.patientName}'s campaign reached ₹${payload.targetAmount.toLocaleString()}`,
            html,
          }),
        });
        status = res.ok ? 'sent' : 'failed';
        if (res.ok) sentCount += 1;
      } catch {
        status = 'failed';
      }
    }

    await db.collection('notifications').add({
      type: 'goal_100_funded',
      campaignId: payload.campaignId,
      recipientEmail: email,
      recipientRole: info.role,
      emailStatus: status,
      alertMessage: `100% Goal Funded celebration for ${payload.patientName} (₹${payload.raisedAmount.toLocaleString()}).`,
      timestamp: new Date().toISOString(),
    }).catch(() => null);
  }

  return { recipientCount: recipients.size, sentCount };
}
