import { NextResponse } from 'next/server';
import { adminDb, requireUser } from '@/lib/server';

export async function POST(request: Request) {
  const user = await requireUser(request, { staff: true });
  if (user instanceof NextResponse) return user;
  try {
    const parsed = await request.json().catch(() => null);
    if (!parsed || typeof parsed !== 'object') {
      return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 });
    }
    const {
      targetName,
      targetPhone,
      callerName,
      contextLabel,
      ambulanceVehicle,
      hospitalName,
    } = parsed as {
      targetName?: string;
      targetPhone?: string;
      callerName?: string;
      contextLabel?: string;
      ambulanceVehicle?: string;
      hospitalName?: string;
    };

    if (!targetPhone) {
      return NextResponse.json({ error: 'Target phone number is required.' }, { status: 400 });
    }

    const accountSid = process.env.TWILIO_ACCOUNT_SID;
    const authToken = process.env.TWILIO_AUTH_TOKEN;
    const fromNumber = process.env.TWILIO_FROM_NUMBER;

    let callStatus: 'bridged_twilio' | 'dialer_logged' | 'failed' = 'dialer_logged';
    let callSid = '';
    let details = 'Call event logged to Firestore; native tel: dialer ready.';

    if (accountSid && authToken && fromNumber) {
      try {
        const cleanTo = targetPhone.replace(/\s+/g, '');
        const xml = (v: unknown) => String(v).replace(/[<>&'"]/g, (c) => `&#${c.charCodeAt(0)};`);
        const twiml = `<Response><Say voice="alice">CareProof Emergency Dispatch alert. ${
          xml(callerName || 'A coordinator')
        } is requesting immediate coordination${
          ambulanceVehicle ? ` for ambulance ${xml(ambulanceVehicle)}` : ''
        }${hospitalName ? ` heading to ${xml(hospitalName)}` : ''}.</Say></Response>`;

        const formBody = new URLSearchParams({
          To: cleanTo,
          From: fromNumber,
          Twiml: twiml,
        });

        const authHeader = Buffer.from(`${accountSid}:${authToken}`).toString('base64');
        const res = await fetch(
          `https://api.twilio.com/2010-04-01/Accounts/${accountSid}/Calls.json`,
          {
            method: 'POST',
            headers: {
              Authorization: `Basic ${authHeader}`,
              'Content-Type': 'application/x-www-form-urlencoded',
            },
            body: formBody.toString(),
          }
        );

        const data = await res.json();
        if (res.ok) {
          callStatus = 'bridged_twilio';
          callSid = data.sid || '';
          details = `Real-time voice call initiated via Twilio (SID: ${callSid}).`;
        } else {
          callStatus = 'failed';
          details = data?.message || 'Twilio voice call failed.';
        }
      } catch (err) {
        console.error('Twilio call request error:', err);
        callStatus = 'failed';
        details = 'Twilio voice call dispatch failed.';
      }
    }

    try {
      await adminDb().collection('logs').add({
        type: 'transit',
        message: `VOICE CALL [${contextLabel || 'Emergency Dispatch'}]: ${callerName || 'Coordinator'} initiated call to ${
          targetName || 'Responder'
        } (${targetPhone})${ambulanceVehicle ? ` — Unit ${ambulanceVehicle}` : ''}. Status: ${callStatus}.`,
        timestamp: new Date().toISOString(),
      });
    } catch (fsErr) {
      console.warn('Could not log call event to Firestore:', fsErr);
    }

    return NextResponse.json({
      success: true,
      callStatus,
      callSid,
      details,
    });
  } catch (err: unknown) {
    console.error('Call dispatch failed:', err);
    return NextResponse.json({ error: 'Call dispatch failed.' }, { status: 500 });
  }
}
