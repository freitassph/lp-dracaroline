import { adsId, applyMeasurement, measurementId, type Measurement } from './analytics';

type Preference = Measurement & { version: number; expiresAt: number };
const necessary: Measurement = { analytics: false, ads: false };
const storageKey = 'caroline-privacidade';
const sessionKey = storageKey + '-recusa-sessao';
const policyVersion = 5;
const withdrawalParam = 'medicao-desativada';
const preferenceLifetime = 180 * 24 * 60 * 60 * 1000;

function readPreference(): Measurement | null {
  if (new URLSearchParams(location.search).get(withdrawalParam) === '1') return necessary;
  try {
    if (sessionStorage.getItem(sessionKey)) return necessary;
  } catch { /* Storage can be denied by browser policy. */ }
  try {
    const record = JSON.parse(localStorage.getItem(storageKey) ?? 'null') as
      (Partial<Preference> & { choice?: 'necessary' | 'analytics' }) | null;
    if (!record || typeof record.expiresAt !== 'number' || record.expiresAt <= Date.now()) return null;
    if (record.version === 2 && record.choice === 'necessary') return necessary;
    if (record.version === 3 && (record.choice === 'necessary' || record.choice === 'analytics')) {
      return { analytics: record.choice === 'analytics', ads: false };
    }
    if ((record.version !== 4 && record.version !== policyVersion) ||
        typeof record.analytics !== 'boolean' || typeof record.ads !== 'boolean') return null;
    // Keep previous grants and refusals. Only new choices cover button visibility.
    return { analytics: record.analytics, ads: record.ads, visibility: record.version === policyVersion && record.analytics };
  } catch {
    return null;
  }
}

function writePreference(choice: Measurement) {
  try {
    localStorage.setItem(storageKey, JSON.stringify({ version: policyVersion, ...choice, expiresAt: Date.now() + preferenceLifetime }));
  } catch {
    try { localStorage.removeItem(storageKey); } catch { /* Storage may have become unavailable. */ }
    return false;
  }
  try { sessionStorage.removeItem(sessionKey); } catch { /* Optional fallback. */ }
  return true;
}

export function setupPrivacy() {
  const banner = document.querySelector<HTMLElement>('[data-cookie-notice]');
  const dialog = document.querySelector<HTMLDialogElement>('#privacy-settings');
  const analyticsOption = dialog?.querySelector<HTMLInputElement>('[data-cookie-option]');
  const adsOption = dialog?.querySelector<HTMLInputElement>('[data-ads-option]');
  const adsRow = adsOption?.closest<HTMLElement>('label');
  const analyticsRow = analyticsOption?.closest<HTMLElement>('label');
  const options = dialog?.querySelector<HTMLElement>('[data-privacy-options]');
  const unavailable = dialog?.querySelector<HTMLElement>('[data-privacy-unavailable]');
  const saveButton = dialog?.querySelector<HTMLButtonElement>('[data-cookie-save]');
  const feedback = dialog?.querySelector<HTMLElement>('[data-privacy-feedback]');
  if (!banner || !dialog || !analyticsOption || !adsOption || !analyticsRow || !adsRow || !options ||
      !unavailable || !saveButton || !feedback) return;

  const canMeasure = !!measurementId || !!adsId;
  const allowAnalytics = banner.querySelector<HTMLButtonElement>('[data-cookie-accept]');
  if (allowAnalytics) allowAnalytics.hidden = !measurementId;
  analyticsRow.hidden = !measurementId;
  adsRow.hidden = !adsId;
  let choice = readPreference();
  if (canMeasure) {
    options.hidden = false;
    saveButton.hidden = false;
    unavailable.hidden = true;
  }

  function renderChoice() {
    analyticsOption!.checked = !!measurementId && !!choice?.analytics;
    adsOption!.checked = !!adsId && !!choice?.ads;
  }
  const syncPreference = () => {
    choice = readPreference();
    banner.hidden = !canMeasure || choice !== null;
    renderChoice();
    applyMeasurement(choice ?? necessary, true);
  };
  syncPreference();

  const save = (nextChoice: Measurement) => {
    if (!canMeasure) return;
    banner.hidden = true;

    if (!writePreference(nextChoice)) {
      let canReload = false;
      try { sessionStorage.setItem(sessionKey, '1'); canReload = true; } catch { /* No storage. */ }
      choice = necessary;
      renderChoice();
      applyMeasurement(necessary, canReload);
      if (!canReload) {
        const safe = new URL(location.pathname, location.origin);
        safe.searchParams.set(withdrawalParam, '1');
        location.replace(safe.href);
        return;
      }
      feedback.textContent = 'Seu navegador não permitiu salvar a preferência. A medição foi desativada nesta visita.';
      feedback.hidden = false;
      if (!dialog.open) dialog.showModal();
      return;
    }
    if (dialog.open) dialog.close();
    choice = { ...nextChoice, visibility: nextChoice.analytics };
    const url = new URL(location.href);
    if (url.searchParams.has(withdrawalParam)) {
      url.searchParams.delete(withdrawalParam);
      history.replaceState(history.state, '', url.href);
    }
    applyMeasurement(choice, true);
  };

  for (const opener of document.querySelectorAll('[data-open-privacy]')) {
    opener.addEventListener('click', () => {
      feedback.hidden = true;
      renderChoice();
      if (!dialog.open) dialog.showModal();
    });
  }

  allowAnalytics?.addEventListener('click', () => save({ analytics: true, ads: false }));
  banner.querySelector('[data-cookie-reject]')?.addEventListener('click', () => save(necessary));
  saveButton.addEventListener('click', () => save({ analytics: !!measurementId && analyticsOption.checked, ads: !!adsId && adsOption.checked }));

  window.addEventListener('storage', event => {
    if (event.key === storageKey || event.key === null) syncPreference();
  });
  window.addEventListener('pageshow', event => {
    if (event.persisted) syncPreference();
  });
}
