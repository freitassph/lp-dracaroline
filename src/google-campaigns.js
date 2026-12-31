// The site, GA4 and the delivery counter share the same verified Google Ads pairs.
// Only constants can leave this function, never a value copied from the URL.
export const campaigns = [
  { code: 'p01', id: '24655474451' }, // Campinas
  { code: 'p02', id: '24659730903' }, // Sumaré
];

export const codes = campaigns.map(c => c.code);

export function googleCampaign(params) {
  const names = params.getAll('utm_campaign');
  const ids = params.getAll('utm_id');
  if (names.length !== 1 || ids.length > 1 || params.has('fbclid')) return;
  return campaigns.find(({ code, id }) => ids.length === 0
    ? names[0] === code
    : ids[0] === id && (names[0] === code || names[0] === 'c-' + id));
}
