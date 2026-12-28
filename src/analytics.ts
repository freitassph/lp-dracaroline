import { campaignFields } from './attribution';
import { site } from './site';

declare global {
  interface Window {
    dataLayer?: IArguments[];
    [flag: `ga-disable-${string}`]: boolean | undefined;
  }
}

const configuredId = import.meta.env.VITE_GA4_MEASUREMENT_ID?.trim();
const publicOrigin = location.origin === site.origin;

export const measurementId =
  publicOrigin && configuredId && /^G-[A-Z0-9]{6,20}$/.test(configuredId) ? configuredId : null;

// The production destination is deliberately pinned. Preview builds cannot activate it.
export const adsId = publicOrigin && import.meta.env.PROD ? 'AW-18627031589' : null;
export type Measurement = { analytics: boolean; ads: boolean };

const sectionHashes = new Set(['#inicio', '#conteudo', '#sobre', '#tratamentos', '#diferenciais', '#contato', '#presencial', '#online', '#leituras', '#faq']);
const pageFields = {
  page_location: site.origin + '/',
  page_title: 'Página inicial',
  page_referrer: '',
};
let active: Measurement | null = null;
let analyticsEnabled = false;

function gtag(..._command: unknown[]) {
  (window.dataLayer ??= []).push(arguments);
}

const bookingButtons = ['header', 'hero', 'contact_1', 'contact_2'] as const;
export type BookingButton = typeof bookingButtons[number];

export function trackBookingClick(button: string | undefined) {
  if (!analyticsEnabled || !measurementId || window[`ga-disable-${measurementId}`] !== false) return;
  // Only emit a known position, never link text, destination or arbitrary DOM values.
  const id = bookingButtons.find(value => value === button);
  if (!id) return;
  gtag('event', 'booking_whatsapp_click', { ...pageFields, button_id: id, send_to: measurementId });
}

function adsReferrerAllowed() {
  // The base measurement can transmit a normalized referrer despite page_referrer.
  // Do not start it for a referrer that could reveal a portal, a diagnosis or a referral.
  if (!document.referrer) return true;
  try {
    const referral = new URL(document.referrer);
    return referral.protocol === 'https:' && !referral.username && !referral.password &&
      !referral.search && !referral.hash && referral.pathname === '/' &&
      new Set([site.origin, 'https://www.google.com', 'https://www.google.com.br']).has(referral.origin);
  } catch {
    return false;
  }
}

function clearCookies(analytics: boolean, ads: boolean) {
  try {
    for (const cookie of document.cookie.split(';')) {
      const name = cookie.split('=')[0].trim();
      if ((!analytics && /^_ga(?:_[A-Z0-9]+)?$/.test(name)) ||
          (!ads && /^_(?:gcl|gac)_/.test(name))) {
        const expired = name + '=; Max-Age=0; Path=/; SameSite=Lax; Secure';
        document.cookie = expired;
        document.cookie = expired + '; Domain=' + location.hostname;
      }
    }
  } catch {
    // Cookie access can be blocked by browser policy.
  }
}

export function applyMeasurement(choices: Measurement, canReload: boolean) {
  // Neither destination should receive article, condition, form or booking URL context.
  const eligible = location.pathname === '/' && !!document.querySelector('[data-home]');
  const next = {
    analytics: eligible && !!measurementId && choices.analytics,
    // Explicit Google Ads opt-in is independent of the prior Analytics preference.
    ads: eligible && !!adsId && choices.ads && adsReferrerAllowed(),
  };

  clearCookies(choices.analytics, choices.ads);
  if (active) {
    if (active.analytics === next.analytics && active.ads === next.ads) return;
    analyticsEnabled = false;
    for (const id of [measurementId, adsId]) {
      if (id) window[`ga-disable-${id}`] = true;
    }
    // Do not emit a consent-mode ping on withdrawal. Discard the runtime and all
    // listeners; the next document starts only the destinations still permitted.
    if (canReload) location.reload();
    else window.stop();
    return;
  }
  if (!next.analytics && !next.ads) return;

  const campaign = next.analytics ? campaignFields(location.search) : {};
  const section = sectionHashes.has(location.hash) ? location.hash : '';
  // Ads requires a clean URL. Restore only the local target of an initial deep link.
  // Never re-scroll someone who opts in later or has already started navigating.
  if (next.ads && section && document.readyState !== 'complete') {
    const target = document.getElementById(section.slice(1));
    if (target) {
      window.addEventListener('load', () => {
        if (location.hash || window.scrollY !== 0 || document.activeElement !== document.body) return;
        target.focus({ preventScroll: true });
        target.scrollIntoView({ behavior: 'instant' });
      }, { once: true });
    }
  }
  const hash = next.ads ? '' : section;
  if (location.search || location.hash !== hash) {
    history.replaceState(history.state, '', '/' + hash);
  }

  active = next;
  analyticsEnabled = next.analytics;
  const consent = {
    ad_storage: 'denied',
    ad_user_data: 'denied',
    ad_personalization: 'denied',
    analytics_storage: 'denied',
  };
  const tagSettings = {
    ads_data_redaction: true,
    allow_google_signals: false,
    allow_ad_personalization_signals: false,
    allow_linker: false,
    cookie_domain: 'none',
    cookie_expires: 90 * 24 * 60 * 60,
    cookie_flags: 'SameSite=Lax;Secure',
    cookie_update: false,
    ...pageFields,
  };

  gtag('consent', 'default', consent);
  gtag('consent', 'update', {
    ...consent,
    ad_storage: next.ads ? 'granted' : 'denied',
    analytics_storage: next.analytics ? 'granted' : 'denied',
  });
  // The Google tag may emit its first hit during startup, before config is processed.
  // Suppress that implicit GA4 view without sharing campaign fields with Ads.
  gtag('set', next.analytics ? { ...tagSettings, send_page_view: false } : tagSettings);
  gtag('js', new Date());
  if (next.analytics && measurementId) {
    window[`ga-disable-${measurementId}`] = false;
    gtag('config', measurementId, { ...tagSettings, ...campaign, send_page_view: false });
    gtag('event', 'page_view', { ...pageFields, ...campaign, send_to: measurementId });
  }
  if (next.ads && adsId) {
    window[`ga-disable-${adsId}`] = false;
    // Base tag only. No conversion, tag grouping, captured forms or user data.
    gtag('config', adsId, { ...tagSettings, send_page_view: true, restricted_data_processing: true, user_data: {} });
  }

  const loaderId = next.analytics && measurementId ? measurementId : adsId;
  if (!loaderId) return;
  const script = document.createElement('script');
  script.async = true;
  script.referrerPolicy = 'no-referrer';
  script.src = 'https://www.googletagmanager.com/gtag/js?id=' + encodeURIComponent(loaderId);
  document.head.append(script);
}
