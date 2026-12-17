import { NextResponse } from "next/server";
import { adminDb, requireUser } from "@/lib/server";
import { writeAuditLog } from "@/lib/audit";
import { emitWorkflowEvent } from "@/lib/workflow";

export interface InvoiceLineItem {
  category: "Consultation" | "Diagnostics" | "Pharmacy" | "ICU / Ward" | "Procedure";
  description: string;
  amountInr: number;
}

export interface InvoiceRecord {
  id: string;
  invoiceNo: string;
  patientUid: string;
  patientName: string;
  hospitalName: string;
  items: InvoiceLineItem[];
  totalAmountInr: number;
  paidAmountInr: number;
  status: "unpaid" | "partial" | "paid";
  createdAt: string;
  updatedAt: string;
}

export interface InsuranceClaimRecord {
  id: string;
  claimNo: string;
  invoiceId: string;
  patientUid: string;
  patientName: string;
  insurerName: string;
  policyNumber: string;
  claimedAmountInr: number;
  missingDocs: string[];
  status: "draft" | "submitted" | "approved" | "rejected";
  rejectionReason?: string;
  createdAt: string;
  updatedAt: string;
}

export async function GET(request: Request) {
  const user = await requireUser(request);
  if (user instanceof NextResponse) return user;

  try {
    const db = adminDb();
    const isBillingViewer = ["billing_staff", "admin", "receptionist", "super_admin"].includes(user.role);

    const [invSnap, clmSnap] = await Promise.all([
      isBillingViewer
        ? db.collection("invoices").limit(50).get()
        : db.collection("invoices").where("patientUid", "==", user.uid).get(),
      isBillingViewer
        ? db.collection("insurance_claims").limit(50).get()
        : db.collection("insurance_claims").where("patientUid", "==", user.uid).get(),
    ]);

    const invoices = invSnap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<InvoiceRecord, "id">) }))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

    const claims = clmSnap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<InsuranceClaimRecord, "id">) }))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

    return NextResponse.json({ invoices, claims });
  } catch (err) {
    console.error("Failed to fetch billing data:", err);
    return NextResponse.json({ error: "Could not load billing data." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const user = await requireUser(request, {
    roles: ["billing_staff", "receptionist", "admin", "super_admin"],
  });
  if (user instanceof NextResponse) return user;

  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body || typeof body.action !== "string") {
    return NextResponse.json({ error: "Invalid action." }, { status: 400 });
  }

  const db = adminDb();
  const now = new Date().toISOString();

  try {
    if (body.action === "create_invoice") {
      const patientName = String(body.patientName || "").trim();
      const patientUid = String(body.patientUid || user.uid).trim();
      const hospitalName = String(body.hospitalName || "MediFlow Partner Hospital").trim();
      const rawItems = Array.isArray(body.items) ? (body.items as Partial<InvoiceLineItem>[]) : [];

      if (!patientName || rawItems.length === 0) {
        return NextResponse.json(
          { error: "patientName and at least one invoice line item are required." },
          { status: 400 }
        );
      }

      const items: InvoiceLineItem[] = rawItems.map((it) => ({
        category: (it.category || "Procedure") as InvoiceLineItem["category"],
        description: String(it.description || "Hospital Service").trim(),
        amountInr: Math.max(0, Number(it.amountInr || 0)),
      }));
      const totalAmountInr = items.reduce((s, i) => s + i.amountInr, 0);

      const ref = db.collection("invoices").doc();
      const invoice: InvoiceRecord = {
        id: ref.id,
        invoiceNo: `INV-${new Date().getFullYear()}-${Math.floor(10000 + Math.random() * 90000)}`,
        patientUid,
        patientName,
        hospitalName,
        items,
        totalAmountInr,
        paidAmountInr: 0,
        status: "unpaid",
        createdAt: now,
        updatedAt: now,
      };
      await ref.set(invoice);

      await writeAuditLog({
        actorUid: user.uid,
        actorRole: user.role,
        action: "create_invoice",
        resourceType: "invoices",
        resourceId: ref.id,
        patientUid,
        outcome: "allowed",
      });

      return NextResponse.json({ success: true, invoice });
    }

    if (body.action === "record_payment") {
      const id = String(body.id || "");
      const amountInr = Math.max(1, Number(body.amountInr || 0));
      const ref = db.collection("invoices").doc(id);
      const snap = await ref.get();
      if (!snap.exists) return NextResponse.json({ error: "Invoice not found." }, { status: 404 });
      const inv = snap.data() as InvoiceRecord;

      const nextPaid = Math.min(inv.totalAmountInr, inv.paidAmountInr + amountInr);
      const status: InvoiceRecord["status"] =
        nextPaid >= inv.totalAmountInr ? "paid" : nextPaid > 0 ? "partial" : "unpaid";

      await ref.update({ paidAmountInr: nextPaid, status, updatedAt: now });
      return NextResponse.json({ success: true, paidAmountInr: nextPaid, status });
    }

    if (body.action === "submit_claim") {
      const invoiceId = String(body.invoiceId || "");
      const insurerName = String(body.insurerName || "PM-JAY / Star Health").trim();
      const policyNumber = String(body.policyNumber || "").trim();
      const hasDischargeDoc = Boolean(body.hasDischargeDoc);
      const hasLabSummary = Boolean(body.hasLabSummary);

      if (!invoiceId || !policyNumber) {
        return NextResponse.json({ error: "invoiceId and policyNumber are required." }, { status: 400 });
      }

      const invSnap = await db.collection("invoices").doc(invoiceId).get();
      if (!invSnap.exists) return NextResponse.json({ error: "Invoice not found." }, { status: 404 });
      const inv = invSnap.data() as InvoiceRecord;

      const missingDocs: string[] = [];
      if (!hasDischargeDoc) missingDocs.push("Signed Discharge Summary");
      if (!hasLabSummary) missingDocs.push("Verified Lab/Diagnostic Report");

      const ref = db.collection("insurance_claims").doc();
      const claim: InsuranceClaimRecord = {
        id: ref.id,
        claimNo: `CLM-${new Date().getFullYear()}-${Math.floor(10000 + Math.random() * 90000)}`,
        invoiceId,
        patientUid: inv.patientUid,
        patientName: inv.patientName,
        insurerName,
        policyNumber,
        claimedAmountInr: inv.totalAmountInr,
        missingDocs,
        status: missingDocs.length > 0 ? "draft" : "submitted",
        createdAt: now,
        updatedAt: now,
      };
      await ref.set(claim);

      await emitWorkflowEvent({
        eventType: "insurance_claim_created",
        idempotencyKey: `claim_${ref.id}`,
        payload: { claimNo: claim.claimNo, status: claim.status, missingDocs },
      });

      return NextResponse.json({ success: true, claim });
    }

    return NextResponse.json({ error: "Unsupported action." }, { status: 400 });
  } catch (err) {
    console.error("Billing operation failed:", err);
    return NextResponse.json({ error: "Billing operation failed." }, { status: 500 });
  }
}
