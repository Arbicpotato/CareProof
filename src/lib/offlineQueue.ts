export interface OfflineQueuedAction {
  id: string;
  endpoint: string;
  payload: Record<string, unknown>;
  label: string;
  queuedAt: string;
}

const STORAGE_KEY = "mediflow_offline_queue_v1";

export function readOfflineQueue(): OfflineQueuedAction[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function enqueueOfflineAction(action: Omit<OfflineQueuedAction, "id" | "queuedAt">): OfflineQueuedAction[] {
  const nextItem: OfflineQueuedAction = {
    id: `off_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    endpoint: action.endpoint,
    payload: action.payload,
    label: action.label,
    queuedAt: new Date().toISOString(),
  };
  const next = [...readOfflineQueue(), nextItem];
  if (typeof window !== "undefined") {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  }
  return next;
}

export async function flushOfflineQueue(
  sender: (endpoint: string, payload: Record<string, unknown>) => Promise<Response>
): Promise<{ synced: number; remaining: OfflineQueuedAction[] }> {
  const queue = readOfflineQueue();
  if (queue.length === 0) return { synced: 0, remaining: [] };

  const remaining: OfflineQueuedAction[] = [];
  let synced = 0;

  for (const item of queue) {
    try {
      const res = await sender(item.endpoint, item.payload);
      if (res.ok) {
        synced++;
      } else {
        remaining.push(item);
      }
    } catch {
      remaining.push(item);
    }
  }

  if (typeof window !== "undefined") {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(remaining));
  }
  return { synced, remaining };
}
