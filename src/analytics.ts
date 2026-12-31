import { campaignFields } from './attribution';
import { startContainer, signalContainer, revokeContainer } from './container';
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
export type Measurement = { analytics: boolean; ads: boolean; visibility?: boolean };

const sectionHashes = new Set(['#inicio', '#conteudo', '#sobre', '#tratamentos', '#diferenciais', '#contato', '#presencial', '#online', '#leituras', '#faq']);
const pageFields = {
  page_location: site.origin + '/',
  page_title: 'Página inicial',
  page_referrer: '',
};
let active: Measurement | null = null;
// Keep only approved labels in this document. Another consent choice may add
// Analytics after an Ads-only choice has already removed the query string.
let entry: ReturnType<typeof campaignFields> | undefined;
let analyticsEnabled = false;
let stopVisibility: (() => void) | undefined;

function gtag(..._command: unknown[]) {
  (window.dataLayer ??= []).push(arguments);
  if (_command[0] === 'event' && typeof _command[1] === 'string') signalContainer(_command[1]);
}

const bookingButtons = ['header', 'hero', 'contact_1', 'contact_2'] as const;
export type BookingButton = typeof bookingButtons[number];
const lastClick = new Map<BookingButton, number>();

// A session can survive a reload, but the original navigation cannot be counted twice.
// Older grants retain the existing click event without new visibility or entry fields.
function paidEntry() {
  if (!active?.visibility || !entry || !('campaign_name' in entry)) return {};
  const nav = globalThis.performance?.getEntriesByType?.('navigation')[0] as PerformanceNavigationTiming | undefined;
  const code = entry.campaign_name;
  return nav?.type === 'navigate' && (code === 'p01' || code === 'p02') ? { entry_code: code } : {};
}

export function trackBookingClick(button: string | undefined) {
  if (!analyticsEnabled || !measurementId || window[`ga-disable-${measurementId}`] !== false) return;
  // Only emit a known position, never link text, destination or arbitrary DOM values.
  const id = bookingButtons.find(value => value === button);
  if (!id) return;
  const now = globalThis.performance?.now?.() ?? Date.now();
  if (now - (lastClick.get(id) ?? -Infinity) < 1200) return;
  lastClick.set(id, now);
  gtag('event', 'booking_whatsapp_click', { ...pageFields, ...paidEntry(), button_id: id, send_to: measurementId });
}

// Measure usable controls only in a visible, consented document. Never read or
// send search terms, text of the link, messaging destination or click identifiers.
function watchBookingButtons(id: string) {
  const pending = new Map<BookingButton, HTMLAnchorElement>();
  for (const position of bookingButtons) {
    const link = document.querySelector<HTMLAnchorElement>('a[data-booking-button="' + position + '"]');
    if (link && link.hostname === 'wa.me' && link.pathname === '/' + site.phone) pending.set(position, link);
  }
  if (!pending.size) return;

  let ready = false;
  let frame = 0;
  const controller = new AbortController();
  const options = { signal: controller.signal, passive: true };
  function inspect() {
    frame = 0;
    if (!analyticsEnabled || window[`ga-disable-${id}`] !== false || document.visibilityState !== 'visible') return;
    if (!ready) {
      ready = true;
      gtag('event', 'landing_ready', { ...pageFields, ...paidEntry(), send_to: id });
    }
    for (const [position, link] of pending) {
      const box = link.getBoundingClientRect();
      if (!box.width || !box.height) continue;
      const x = box.left + box.width / 2;
      const y = box.top + box.height / 2;
      if (!link.contains(document.elementFromPoint(x, y))) continue;
      pending.delete(position);
      gtag('event', 'whatsapp_visible', { ...pageFields, ...paidEntry(), button_id: position, send_to: id });
    }
    if (!pending.size) controller.abort();
  }
  function schedule() {
    if (!frame && !controller.signal.aborted) frame = requestAnimationFrame(inspect);
  }
  for (const type of ['scroll', 'resize', 'pageshow', 'load']) {
    window.addEventListener(type, schedule, options);
  }
  document.addEventListener('visibilitychange', schedule, options);
  document.addEventListener('close', schedule, { ...options, capture: true });
  schedule();
  return () => {
    controller.abort();
    cancelAnimationFrame(frame);
  };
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
    visibility: eligible && !!measurementId && choices.analytics && choices.visibility === true,
    // Explicit Google Ads opt-in is independent of the prior Analytics preference.
    ads: eligible && !!adsId && choices.ads && adsReferrerAllowed(),
  };

  clearCookies(choices.analytics, choices.ads);
  const previous = active;
  if (previous && ((previous.analytics && !next.analytics) || (previous.ads && !next.ads))) {
    analyticsEnabled = false;
    revokeContainer();
    stopVisibility?.();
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

  function syncVisibility() {
    if (previous?.visibility && !next.visibility) stopVisibility?.();
    if (next.visibility && !previous?.visibility && measurementId) {
      stopVisibility = watchBookingButtons(measurementId);
    }
  }
  if (previous && previous.analytics === next.analytics && previous.ads === next.ads) {
    active = next;
    syncVisibility();
    return;
  }

  entry ??= campaignFields(location.search);
  const campaign = next.analytics ? entry : {};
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
    try {
      history.replaceState(history.state, '', '/' + hash);
    } catch {
      // A sandbox can deny history writes. Never load a tag with an unsafe URL.
      return;
    }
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

  if (!previous) gtag('consent', 'default', consent);
  gtag('consent', 'update', {
    ...consent,
    ad_storage: next.ads ? 'granted' : 'denied',
    analytics_storage: next.analytics ? 'granted' : 'denied',
  });
  // Ads can load first. Suppress implicit views from the start or a later
  // Analytics grant can generate a second, unattributed page_view.
  gtag('set', { ...tagSettings, send_page_view: false });
  if (!previous) gtag('js', new Date());
  if (next.analytics && !previous?.analytics && measurementId) {
    window[`ga-disable-${measurementId}`] = false;
    gtag('config', measurementId, { ...tagSettings, ...campaign, send_page_view: false });
    gtag('event', 'page_view', { ...pageFields, ...campaign, send_to: measurementId });
  }
  if (next.ads && !previous?.ads && adsId) {
    window[`ga-disable-${adsId}`] = false;
    // Only the consented home view. The observation action has no monetary
    // value and is independent of GA4 engagement and booking events.
    gtag('config', adsId, { ...tagSettings, send_page_view: false, restricted_data_processing: true, user_data: {} });
    gtag('event', 'conversion', {
      ...pageFields,
      send_to: adsId + '/WdF1CNjz-dAdEKXkh7JF',
      value: 0,
      currency: 'BRL',
      restricted_data_processing: true,
    });
  }

  const loaderId = next.analytics && measurementId ? measurementId : adsId;
  if (!previous && loaderId) {
    const script = document.createElement('script');
    script.async = true;
    script.referrerPolicy = 'no-referrer';
    script.src = 'https://www.googletagmanager.com/gtag/js?id=' + encodeURIComponent(loaderId);
    document.head.append(script);
  }
  if (next.analytics && measurementId) startContainer(measurementId);
  syncVisibility();
}
