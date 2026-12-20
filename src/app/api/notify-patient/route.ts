import { NextResponse } from 'next/server';
import { adminDb, requireUser, isStaff } from '@/lib/server';
import { isAwsIamConfigured, sendSnsSms } from '@/lib/aws';

export async function POST(request: Request) {
  const user = await requireUser(request);
  if (user instanceof NextResponse) return user;
  try {
    let body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 });
    }

    // Donors may only trigger the alert for their own receipt, with every field read from the server.
    if (!isStaff(user.role)) {
      const receipt = (await adminDb().collection('receipts').doc(String(body.receiptId)).get()).data();
      if (receipt?.donorUid !== user.uid) return NextResponse.json({ error: 'Not allowed.' }, { status: 403 });
      const campaign = (await adminDb().collection('campaigns').doc(receipt.campaignId).get()).data();
      body = {
        eventType: 'donation',
        patientName: receipt.patientName,
        patientPhone: campaign?.patientPhone,
        donorName: receipt.donorName,
        amountInr: receipt.amountInr,
        hospitalName: receipt.hospitalName,
      };
    }
    const {
      eventType, // 'donation' | 'ambulance_dispatch'
      patientName,
      patientPhone,
      donorName,
      amountInr,
      ambulanceVehicle,
      driverName,
      driverPhone,
      hospitalName,
    } = body;

    if (!patientPhone) {
      return NextResponse.json({ error: 'patientPhone is required.' }, { status: 400 });
    }

    const cleanPhone = String(patientPhone).replace(/\s+/g, '');

    const alertMessage =
      eventType === 'ambulance_dispatch'
        ? `MediTrust Emergency Alert: Ambulance ${ambulanceVehicle || 'Unit'} (Driver: ${
            driverName || 'Assigned'
          }, ${driverPhone || ''}) has been dispatched to ${
            hospitalName || 'your partner hospital'
          } for ${patientName || 'Patient'}.`
        : `MediTrust Update: ${donorName || 'A supporter'} just contributed ₹${Number(
            amountInr || 0
          ).toLocaleString()} toward ${patientName || 'your'} treatment at ${
            hospitalName || 'the partner hospital'
          }.`;

    const waToken = process.env.WHATSAPP_ACCESS_TOKEN;
    const waPhoneId = process.env.WHATSAPP_PHONE_NUMBER_ID;
    const twilioSid = process.env.TWILIO_ACCOUNT_SID;
    const twilioToken = process.env.TWILIO_AUTH_TOKEN;
    const twilioFrom = process.env.TWILIO_FROM_NUMBER;

    let deliveryChannel: 'whatsapp' | 'twilio_sms' | 'aws_sns' | 'logged_only' = 'logged_only';
    let deliveryStatus: 'sent' | 'logged_only' | 'failed' = 'logged_only';
    let providerDetails = 'No WhatsApp/Twilio/AWS SNS credentials configured; alert logged to Firestore.';

    // 1. Try WhatsApp Cloud API if configured
    if (waToken && waPhoneId) {
      try {
        const waTo = cleanPhone.replace(/^\+/, '');
        const res = await fetch(`https://graph.facebook.com/v20.0/${waPhoneId}/messages`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${waToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            messaging_product: 'whatsapp',
            to: waTo,
            type: 'text',
            text: { body: alertMessage },
          }),
        });
        if (res.ok) {
          deliveryChannel = 'whatsapp';
          deliveryStatus = 'sent';
          providerDetails = 'Delivered via WhatsApp Cloud API.';
        } else {
          deliveryStatus = 'failed';
          providerDetails = await res.text();
        }
      } catch (err) {
        console.error('WhatsApp API error:', err);
        deliveryStatus = 'failed';
        providerDetails = 'WhatsApp delivery failed.';
      }
    }
    // 2. Otherwise try Twilio SMS if configured
    else if (twilioSid && twilioToken && twilioFrom) {
      try {
        const authHeader = Buffer.from(`${twilioSid}:${twilioToken}`).toString('base64');
        const formBody = new URLSearchParams({
          To: cleanPhone,
          From: twilioFrom,
          Body: alertMessage,
        });
        const res = await fetch(
          `https://api.twilio.com/2010-04-01/Accounts/${twilioSid}/Messages.json`,
          {
            method: 'POST',
            headers: {
              Authorization: `Basic ${authHeader}`,
              'Content-Type': 'application/x-www-form-urlencoded',
            },
            body: formBody.toString(),
          }
        );
        if (res.ok) {
          deliveryChannel = 'twilio_sms';
          deliveryStatus = 'sent';
          providerDetails = 'Delivered via Twilio SMS.';
        } else {
          deliveryStatus = 'failed';
          providerDetails = await res.text();
        }
      } catch (err) {
        console.error('Twilio SMS error:', err);
        deliveryStatus = 'failed';
        providerDetails = 'Twilio SMS delivery failed.';
      }
    }
    // 3. Otherwise try AWS SNS SMS if IAM credentials are configured
    else if (isAwsIamConfigured()) {
      try {
        const snsRes = await sendSnsSms({ phoneNumber: cleanPhone, message: alertMessage });
        deliveryChannel = 'aws_sns';
        deliveryStatus = 'sent';
        providerDetails = `Delivered via AWS SNS SMS (MessageId: ${snsRes.messageId || 'ok'}).`;
      } catch (err) {
        console.error('AWS SNS SMS error:', err);
        deliveryStatus = 'failed';
        providerDetails = 'AWS SNS SMS delivery failed.';
      }
    }

    await adminDb().collection('notifications').add({
      type: 'patient_sms_whatsapp',
      eventType: eventType || 'donation',
      patientName: patientName || 'Patient',
      patientPhone: cleanPhone,
      alertMessage,
      deliveryChannel,
      deliveryStatus,
      providerDetails,
      timestamp: new Date().toISOString(),
    }).catch(() => null);

    await adminDb().collection('logs').add({
      type: eventType === 'ambulance_dispatch' ? 'transit' : 'donation',
      message: `INSTANT ALERT [${deliveryChannel.toUpperCase()}]: ${alertMessage}`,
      timestamp: new Date().toISOString(),
    }).catch(() => null);

    return NextResponse.json({
      success: true,
      deliveryChannel,
      deliveryStatus,
      alertMessage,
      providerDetails,
    });
  } catch (err: unknown) {
    console.error('Patient alert failed:', err);
    return NextResponse.json({ error: 'Patient alert failed.' }, { status: 500 });
  }
}
