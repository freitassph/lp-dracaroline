import { bookingSource } from './site.ts';
import { googleCampaign } from './google-campaigns.js';

const channels = {
  google: ['cpc', 'organic'],
  bing: ['cpc', 'organic'],
  instagram: ['paid_social', 'social'],
  facebook: ['paid_social', 'social'],
  meta: ['paid_social'],
  chatgpt: ['referral'],
  perplexity: ['referral'],
} as const;

// These numbers identify the two ads, never an individual click. Only coarse
// labels are allowed in Analytics, even if the address contains arbitrary text.
function campinasContent(params: URLSearchParams) {
  const contents = params.getAll('utm_content');
  if (contents.length !== 1) return;
  switch (contents[0]) {
    case '835334751499': return 'a1';
    case '836304981830': return 'a2';
  }
}

export function campaignFields(search: string) {
  const params = new URLSearchParams(search);
  if (params.getAll('utm_source').length > 1 || params.getAll('utm_medium').length > 1) return {};

  // Read before the URL is scrubbed. No raw click ID or untrusted campaign label leaves the page.
  if (bookingSource(search, '') === 'googleAds') {
    const campaign = googleCampaign(params);
    const content = campaign?.code === 'p01' ? campinasContent(params) : undefined;
    return {
      campaign_source: 'google',
      campaign_medium: 'cpc',
      ...(campaign ? { campaign_id: campaign.id, campaign_name: campaign.code } : {}),
      ...(content ? { campaign_content: content } : {}),
    };
  }
  if (['gclid', 'gbraid', 'wbraid'].some(key => params.get(key)?.trim())) return {};
  const source = params.get('utm_source')?.toLowerCase();
  if (source === 'google' && params.has('fbclid')) return {};
  if (!source || !Object.prototype.hasOwnProperty.call(channels, source)) return {};

  const approvedMedia: readonly string[] = channels[source as keyof typeof channels];
  const medium = params.get('utm_medium')?.toLowerCase();
  if (source === 'meta' && medium !== 'paid_social') return {};
  if (medium !== undefined && !approvedMedia.includes(medium)) return {};
  return {
    campaign_source: source,
    campaign_medium: medium ?? approvedMedia[approvedMedia.length - 1],
  };
}
