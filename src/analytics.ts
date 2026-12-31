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

export type Measurement = { analytics: boolean; visibility?: boolean };

const sectionHashes = new Set(['#inicio', '#conteudo', '#sobre', '#tratamentos', '#diferenciais', '#contato', '#presencial', '#online', '#leituras', '#faq']);
const pageFields = {
  page_location: site.origin + '/',
  page_title: 'Página inicial',
  page_referrer: '',
};
let active: Measurement | null = null;
// Keep only allowlisted attribution for this document after cleaning its URL.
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

function clearCookies(analytics: boolean) {
  try {
    for (const cookie of document.cookie.split(';')) {
      const name = cookie.split('=')[0].trim();
      if ((!analytics && /^_ga(?:_[A-Z0-9]+)?$/.test(name)) ||
          /^_(?:gcl|gac)_/.test(name)) {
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
  // Ignore advertising grants saved by older versions. Only the home can measure audience.
  const permitted = location.pathname === '/' && !!document.querySelector('[data-home]') && choices.analytics;
  clearCookies(choices.analytics);
  if (!permitted || !measurementId) {
    if (!active) return;
    analyticsEnabled = false;
    revokeContainer();
    stopVisibility?.();
    if (measurementId) window[`ga-disable-${measurementId}`] = true;
    // Discard listeners without sending a consent ping on withdrawal.
    if (canReload) location.reload();
    else window.stop();
    return;
  }
  if (active) {
    if (active.visibility && !choices.visibility) stopVisibility?.();
    if (!active.visibility && choices.visibility) stopVisibility = watchBookingButtons(measurementId);
    active = choices;
    return;
  }

  const campaign = campaignFields(location.search);
  const hash = sectionHashes.has(location.hash) ? location.hash : '';
  if (location.search || location.hash !== hash) {
    try {
      history.replaceState(history.state, '', '/' + hash);
    } catch {
      // Never load a tag if the URL cannot be scrubbed.
      return;
    }
  }

  entry = campaign;
  active = choices;
  analyticsEnabled = true;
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
  gtag('consent', 'update', { ...consent, analytics_storage: 'granted' });
  gtag('set', { ...tagSettings, send_page_view: false });
  gtag('js', new Date());
  window[`ga-disable-${measurementId}`] = false;
  gtag('config', measurementId, { ...tagSettings, ...campaign, send_page_view: false });
  gtag('event', 'page_view', { ...pageFields, ...campaign, send_to: measurementId });

  const script = document.createElement('script');
  script.async = true;
  script.referrerPolicy = 'no-referrer';
  script.src = 'https://www.googletagmanager.com/gtag/js?id=' + encodeURIComponent(measurementId);
  document.head.append(script);
  startContainer(measurementId);
  if (choices.visibility) stopVisibility = watchBookingButtons(measurementId);
}
