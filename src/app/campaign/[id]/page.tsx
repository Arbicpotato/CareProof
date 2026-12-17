import CampaignPublicView from '@/components/campaign/CampaignPublicView';

export default async function CampaignDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const decodedId = decodeURIComponent(id);

  return <CampaignPublicView campaignId={decodedId} />;
}
