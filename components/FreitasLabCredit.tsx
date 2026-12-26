import './freitaslab-credit.css';
// Import freitaslab-credit.css once in the app/layout or global stylesheet.
// No client directive, JavaScript handler or icon dependency is required.
export function FreitasLabCredit({ theme = 'light' }: { theme?: 'light' | 'dark' }) {
  return (
    <a className="fl-credit" data-theme={theme} href="https://www.instagram.com/eupedrofreitas_/" target="_blank" rel="noopener noreferrer" aria-label="Veanio · Pedro Freitas. Design e tecnologia que elevam a saúde. Instagram de Pedro Freitas (abre em nova aba)">
      <svg className="fl-credit__logo" width="27" height="27" viewBox="0 0 512 512" aria-hidden="true" focusable="false">
        <g transform="translate(16 16) scale(4.8)"><path d="M2 21H18Q29 21 34 32L45 57L34 83Z" fill="currentColor" /><path d="M38 90L69 18Q73 8 84 8H99L68 80Q64 90 53 90Z" fill="currentColor" /></g>
      </svg>
      <span className="fl-credit__copy">
        <span className="fl-credit__line"><strong>Veanio</strong><span className="fl-credit__separator"> · </span>Pedro Freitas</span>
        <span className="fl-credit__tagline">Design e tecnologia que elevam a saúde.</span>
      </span>
      <svg className="fl-credit__arrow" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false"><path d="M7 17 17 7M7 7h10v10" /></svg>
    </a>
  );
}
