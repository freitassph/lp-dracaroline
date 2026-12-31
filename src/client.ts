import { setupPrivacy } from './consent';
import { trackBookingClick } from './analytics';
import { bookingSource, bookingUrl, site } from './site';

function setupMenu() {
  const menu = document.querySelector<HTMLDialogElement>('#site-menu');
  const toggle = document.querySelector<HTMLButtonElement>('[data-open-menu]');
  if (!menu || !toggle) return;

  toggle.addEventListener('click', () => { if (!menu.open) menu.showModal(); });
  menu.addEventListener('click', event => {
    const link = (event.target as Element).closest<HTMLAnchorElement>('a[href]');
    if (!link || event.defaultPrevented || !(event instanceof MouseEvent) ||
      event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;

    menu.close();
    const href = link.getAttribute('href');
    if (!href?.startsWith('#')) return;

    const target = document.getElementById(href.slice(1));
    if (!target) return;

    requestAnimationFrame(() => target.focus({ preventScroll: true }));
  });

  const desktop = window.matchMedia('(min-width: 1101px)');
  const closeOnDesktop = () => { if (desktop.matches && menu.open) menu.close(); };
  if (desktop.addEventListener) desktop.addEventListener('change', closeOnDesktop);
  else desktop.addListener?.(closeOnDesktop);
}

function setupBooking() {
  // Read once before consent processing removes query parameters from the address bar.
  const source = bookingSource(location.search, document.referrer);
  for (const link of document.querySelectorAll<HTMLAnchorElement>('a[data-booking-mode]')) {
    const mode = link.dataset.bookingMode;
    if (mode !== 'inPerson' && mode !== 'online') continue;
    // Native navigation also works without scripts and when a browser blocks pop-ups.
    link.href = bookingUrl(mode, source);
    link.addEventListener('click', event => {
      if (!event.defaultPrevented && link.origin === 'https://wa.me' && link.pathname === '/' + site.phone) {
        trackBookingClick(link.dataset.bookingButton);
      }
    });
  }
}

function setupNumberCopy() {
  const button = document.querySelector<HTMLButtonElement>('[data-copy-phone]');
  const result = document.querySelector<HTMLElement>('[data-copy-result]');
  if (!button || !result || !navigator.clipboard?.writeText) return;
  button.hidden = false;
  button.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText('+' + site.phone);
      result.textContent = 'Número copiado.';
    } catch {
      result.textContent = 'Selecione o número acima para copiá-lo.';
    }
  });
}

function setupMotion() {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches || !('IntersectionObserver' in window)) return;
  const viewport = new IntersectionObserver(entries => {
    for (const { target, isIntersecting } of entries) {
      if (!isIntersecting) continue;
      (target as HTMLElement).dataset.inView = 'true';
      viewport.unobserve(target);
    }
  }, { threshold: .14 });

  document.querySelectorAll('[data-reveal], .areas').forEach(target => viewport.observe(target));
}

setupBooking();
setupNumberCopy();
if (typeof window.HTMLDialogElement?.prototype.showModal === 'function') {
  for (const button of document.querySelectorAll('dialog [data-close-dialog]')) {
    button.addEventListener('click', () => button.closest('dialog')?.close());
  }

  document.documentElement.dataset.siteReady = 'true';
  setupPrivacy();
  setupMenu();
}
setupMotion();
