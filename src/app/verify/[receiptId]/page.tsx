import { notFound } from 'next/navigation';
import VerifyReceiptView from '@/components/verify/VerifyReceiptView';
import { adminDb } from '@/lib/server';

export default async function VerifyReceiptPage({
  params,
}: {
  params: Promise<{ receiptId: string }>;
}) {
  const { receiptId } = await params;
  const decodedId = decodeURIComponent(receiptId || '').trim();
  if (!decodedId) {
    notFound();
  }

  let missing = false;
  try {
    const snap = await adminDb().collection('receipts').doc(decodedId).get();
    missing = !snap.exists;
  } catch {
    // Allow client-side fallback when Admin SDK credentials are absent (e.g. isolated builds)
  }
  if (missing) {
    notFound();
  }

  return <VerifyReceiptView receiptId={decodedId} />;
}
