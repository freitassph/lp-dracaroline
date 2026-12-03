import { setupPrivacy } from './consent';
import { trackBookingClick } from './analytics';
import { bookingDescriptions, contactLinks, doctoraliaProfile, type BookingMode } from './site';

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
  desktop.addEventListener('change', () => { if (desktop.matches && menu.open) menu.close(); });
}

function setupBooking() {
  const dialog = document.querySelector<HTMLDialogElement>('#booking-dialog');
  const description = dialog?.querySelector('#booking-description');
  const whatsapp = dialog?.querySelector<HTMLButtonElement>('[data-booking-whatsapp]');
  const doctoralia = dialog?.querySelector<HTMLButtonElement>('[data-booking-doctoralia]');
  if (!dialog || !description || !whatsapp || !doctoralia) return;

  let mode: BookingMode = 'general';
  const menu = document.querySelector<HTMLDialogElement>('#site-menu');
  const menuToggle = document.querySelector<HTMLButtonElement>('[data-open-menu]');
  for (const opener of document.querySelectorAll<HTMLButtonElement>('[data-booking-mode]')) {
    opener.addEventListener('click', () => {
      if (dialog.open) return;
      const requestedMode = opener.dataset.bookingMode;
      mode = requestedMode === 'inPerson' || requestedMode === 'online' ? requestedMode : 'general';
      description.textContent = bookingDescriptions[mode];

      if (menu?.open && menu.contains(opener)) {
        menu.close();
        menuToggle?.focus({ preventScroll: true });
      } else {
        opener.focus({ preventScroll: true });
      }
      dialog.showModal();
    });
  }

  // Keep booking destinations out of link-click auto collection.
  whatsapp.addEventListener('click', () => {
    window.open(contactLinks[mode], '_blank', 'noopener,noreferrer');
    trackBookingClick('whatsapp');
  });
  doctoralia.addEventListener('click', () => {
    window.open(doctoraliaProfile, '_blank', 'noopener,noreferrer');
    trackBookingClick('doctoralia');
  });

  let startedOnBackdrop = false;
  dialog.addEventListener('pointerdown', event => { startedOnBackdrop = event.target === dialog; });
  dialog.addEventListener('click', event => {
    if (startedOnBackdrop && event.target === dialog) dialog.close();
    startedOnBackdrop = false;
  });

  const controls = Array.from(dialog.querySelectorAll<HTMLElement>('button, a[href]'));
  dialog.addEventListener('keydown', event => {
    if (event.key !== 'Tab') return;
    const focusedIndex = controls.findIndex(control => control === document.activeElement);
    const nextIndex = event.shiftKey
      ? (focusedIndex > 0 ? focusedIndex - 1 : controls.length - 1)
      : (focusedIndex + 1) % controls.length;
    event.preventDefault();
    controls[nextIndex]?.focus();
  });
  document.documentElement.dataset.bookingReady = 'true';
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

if ('HTMLDialogElement' in window && typeof HTMLDialogElement.prototype.showModal === 'function') {
  for (const button of document.querySelectorAll('dialog [data-close-dialog]')) {
    button.addEventListener('click', () => button.closest('dialog')?.close());
  }

  setupMenu();
  setupBooking();
  document.documentElement.dataset.siteReady = 'true';
  setupPrivacy();
}
setupMotion();
