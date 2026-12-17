import { adminDb } from "@/lib/server";
import type { WorkflowInstance } from "@/lib/db";

const MAX_ATTEMPTS = 3;

/**
 * Idempotent event-driven workflow dispatcher backed by `workflow_instances`.
 * Guarantees duplicate events with the same `idempotencyKey` are skipped once completed,
 * and failed side-effects (e.g. notifications/AI) never invalidate saved clinical records.
 */
export async function emitWorkflowEvent(params: {
  eventType: string;
  idempotencyKey: string;
  payload: Record<string, unknown>;
  handler?: () => Promise<void>;
}): Promise<{ status: WorkflowInstance["status"]; workflowId: string | null; deduplicated: boolean }> {
  const { eventType, idempotencyKey, payload, handler } = params;
  const now = new Date().toISOString();

  try {
    const db = adminDb();
    const existingSnap = await db
      .collection("workflow_instances")
      .where("idempotencyKey", "==", idempotencyKey)
      .limit(1)
      .get();

    if (!existingSnap.empty) {
      const doc = existingSnap.docs[0];
      const data = doc.data() as WorkflowInstance;
      if (data.status === "completed") {
        return { status: "completed", workflowId: doc.id, deduplicated: true };
      }
    }

    const ref = existingSnap.empty
      ? db.collection("workflow_instances").doc()
      : existingSnap.docs[0].ref;
    const prevAttempts = existingSnap.empty
      ? 0
      : Number((existingSnap.docs[0].data() as WorkflowInstance).attempts || 0);

    const baseRecord: WorkflowInstance = {
      id: ref.id,
      eventType,
      idempotencyKey,
      status: "pending",
      payload,
      attempts: prevAttempts + 1,
      createdAt: existingSnap.empty
        ? now
        : String((existingSnap.docs[0].data() as WorkflowInstance).createdAt || now),
      updatedAt: now,
    };

    await ref.set(baseRecord, { merge: true });

    if (!handler) {
      await ref.update({ status: "completed", updatedAt: new Date().toISOString() });
      return { status: "completed", workflowId: ref.id, deduplicated: false };
    }

    try {
      await handler();
      await ref.update({ status: "completed", updatedAt: new Date().toISOString() });
      return { status: "completed", workflowId: ref.id, deduplicated: false };
    } catch (handlerErr) {
      const errMsg = handlerErr instanceof Error ? handlerErr.message : String(handlerErr);
      const nextStatus: WorkflowInstance["status"] =
        baseRecord.attempts >= MAX_ATTEMPTS ? "dead_letter" : "failed";
      await ref.update({
        status: nextStatus,
        lastError: errMsg.slice(0, 400),
        updatedAt: new Date().toISOString(),
      });
      return { status: nextStatus, workflowId: ref.id, deduplicated: false };
    }
  } catch (err) {
    console.warn("Workflow dispatch skipped:", err);
    return { status: "failed", workflowId: null, deduplicated: false };
  }
}
