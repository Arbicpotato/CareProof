import { notFound } from 'next/navigation';
import CampaignPublicView from '@/components/campaign/CampaignPublicView';
import { adminDb } from '@/lib/server';

export default async function CampaignDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const decodedId = decodeURIComponent(id);

  // Return a real HTTP 404 for unknown non-demo campaign IDs when Firestore Admin is available
  if (!decodedId.startsWith('demo-')) {
    try {
      const snap = await adminDb().collection('campaigns').doc(decodedId).get();
      if (!snap.exists) {
        notFound();
      }
    } catch {
      // Allow client-side fallback when Admin SDK credentials are absent (e.g. isolated builds)
    }
  }

  return <CampaignPublicView campaignId={decodedId} />;
}
