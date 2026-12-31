import { googleCampaign } from '../src/google-campaigns.js';
export { codes } from '../src/google-campaigns.js';

const ORIGIN = 'https://dracarolineaires.com.br';

const clock = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit',
});

export function dayBR(date) {
  return clock.format(date);
}

// Only an incoming top-level navigation. No referral, click ID, IP, cookie or URL in storage.
export function campaign(request) {
  const url = new URL(request.url);
  if (url.origin !== ORIGIN || url.pathname !== '/' || request.method !== 'GET') return;
  const h = request.headers;
  if (h.get('sec-fetch-mode') !== 'navigate' || h.get('sec-fetch-dest') !== 'document' ||
      !['cross-site', 'none'].includes(h.get('sec-fetch-site')) ||
      !h.get('accept')?.includes('text/html') || h.has('purpose') || h.has('sec-purpose') ||
      h.has('x-moz') || h.has('x-middleware-prefetch') || h.has('next-router-prefetch') ||
      /bot\b|spider|crawler|headless|adsbot|mediapartners|preview|lighthouse|pagespeed|facebookexternalhit/i.test(h.get('user-agent') || '')) return;
  function single(key) {
    const values = url.searchParams.getAll(key);
    return values.length === 1 ? values[0] : undefined;
  }
  if (single('utm_source') !== 'google' || single('utm_medium') !== 'cpc') return;
  return googleCampaign(url.searchParams)?.code;
}

export function validDay(day) {
  if (!/^20\d{2}-\d{2}-\d{2}$/.test(day)) return false;
  const time = Date.parse(day + 'T00:00:00Z');
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === day;
}
