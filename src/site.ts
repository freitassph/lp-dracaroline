export const site = {
  origin: 'https://dracarolineaires.com.br',
  name: 'Dra. Caroline Aires',
  fullName: 'Caroline Aires Henrique de Santana',
  specialty: 'Psiquiatria',
  crm: '166488',
  rqe: '104664',
  office: {
    name: 'Espaço Núr',
    street: 'Rua Percílio Neto, 293',
    neighborhood: 'Parque Taquaral',
    city: 'Campinas',
    region: 'SP',
    postalCode: '13087-090',
  },
  phone: '5519990143494',
  phoneLabel: '(19) 99014-3494',
  instagram: 'https://www.instagram.com/dracarolineaires/',
  portrait: '/assets/caroline-aires-1080.webp',
  socialImage: '/assets/og-caroline.png',
  title: 'Psiquiatra em Campinas | Dra. Caroline Aires',
  description: 'Psiquiatria particular para adultos no Espaço Núr, Parque Taquaral, em Campinas. Conheça a Dra. Caroline Aires e consulte horários pelo WhatsApp.',
} as const;

const whatsappBase = `https://wa.me/${site.phone}`;
export type BookingMode = 'inPerson' | 'online';
const introductions = {
  site: 'Vim pelo site da Dra. Caroline.',
  googleAds: 'Vi o anúncio no Google.',
  google: 'Encontrei o site da Dra. Caroline pelo Google.',
  instagram: 'Conheci a Dra. Caroline pelo Instagram.',
};
type Source = keyof typeof introductions;

// Only a fixed phrase leaves the page. Never interpolate an incoming URL, term or click ID.
export function bookingSource(search: string, referrer: string): Source {
  const params = new URLSearchParams(search);
  const sources = params.getAll('utm_source');
  const media = params.getAll('utm_medium');
  if (sources.length > 1 || media.length > 1) return 'site';
  const source = sources[0]?.toLowerCase();
  const medium = media[0]?.toLowerCase();
  const googleClick = ['gclid', 'gbraid', 'wbraid'].some(key => !!params.get(key)?.trim());
  if (googleClick && (params.has('fbclid') || (source && source !== 'google') || (medium && medium !== 'cpc'))) return 'site';
  if (googleClick || (source === 'google' && medium === 'cpc' && !params.has('fbclid'))) return 'googleAds';
  if (source === 'google' && (!medium || medium === 'organic') && !params.has('fbclid')) return 'google';
  if (source === 'instagram' && (!medium || medium === 'social' || medium === 'paid_social')) return 'instagram';
  if (sources.length || media.length || !referrer) return 'site';
  try {
    const { origin } = new URL(referrer);
    if (['https://instagram.com', 'https://www.instagram.com', 'https://l.instagram.com'].includes(origin)) return 'instagram';
    if (!params.has('fbclid') && ['https://www.google.com', 'https://www.google.com.br'].includes(origin)) return 'google';
  } catch { /* Unrecognized referral. */ }
  return 'site';
}

export function bookingUrl(mode: BookingMode, source: Source = 'site') {
  if (source === 'googleAds' && mode === 'inPerson') {
    return whatsappBase + '?text=' + encodeURIComponent('Olá! ' + introductions[source] + ' Quais são os valores e horários para a primeira consulta presencial em Campinas?');
  }
  const request = mode === 'inPerson'
    ? 'Quais os valores e horários para consulta presencial no Espaço Núr em Campinas?'
    : 'Quais os valores e horários para consulta online por videochamada?';
  return whatsappBase + '?text=' + encodeURIComponent('Olá! ' + introductions[source] + ' ' + request);
}

export const contactLinks = { privacy: whatsappBase };

const { name, street, neighborhood, city, region, postalCode } = site.office;
export const mapsRoute = 'https://www.google.com/maps/dir/?api=1&destination=' +
  encodeURIComponent(`${name}, ${street}, ${neighborhood}, ${city} - ${region}, ${postalCode}`);
export const credentials = `CRM-SP ${site.crm} · RQE ${site.rqe}`;

export const menuItems = [
  { label: 'Sobre', href: '#sobre' },
  { label: 'Atuação', href: '#tratamentos' },
  { label: 'A consulta', href: '#diferenciais' },
  { label: 'Leituras', href: '#leituras' },
  { label: 'Dúvidas', href: '#faq' },
] as const;
