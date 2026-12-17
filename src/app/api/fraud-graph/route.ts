import { NextResponse } from "next/server";
import { adminDb, requireUser } from "@/lib/server";
import { detectFraudRings, type GraphCampaignInput } from "@/lib/fraudGraph";

export async function GET(request: Request) {
  const user = await requireUser(request, { staff: true });
  if (user instanceof NextResponse) return user;

  try {
    const snap = await adminDb().collection("campaigns").limit(100).get();
    const campaigns: GraphCampaignInput[] = snap.docs.map((d) => {
      const data = d.data() as Omit<GraphCampaignInput, "id">;
      return {
        id: d.id,
        title: data.title,
        patientName: data.patientName,
        patientPhone: data.patientPhone,
        hospitalName: data.hospitalName,
        createdByUid: data.createdByUid,
        donors: Array.isArray(data.donors) ? data.donors : [],
      };
    });

    const report = detectFraudRings(campaigns);
    return NextResponse.json({ success: true, ...report });
  } catch (err) {
    console.error("Fraud graph analysis failed:", err);
    return NextResponse.json({ error: "Failed to run fraud ring graph analysis." }, { status: 500 });
  }
}
