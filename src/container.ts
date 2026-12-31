// Contêiner da conta do titular. A tag direta continua como único emissor do GA4.
// A fila separada recebe só o nome de ações autorizadas, sem parâmetros ou texto do visitante.
type ConsentLayer = Window & { veanioGtm?: unknown[] };
const actions = new Set(["landing_ready", "whatsapp_visible", "booking_whatsapp_click"]);
let enabled = false;
function containerConsent(granted: boolean) {
  const layer = (window as ConsentLayer).veanioGtm;
  if (!layer) return;
  function command(...values: unknown[]) {
    if (values.length !== 3) return;
    // O modo de consentimento do Google exige o objeto Arguments.
    layer?.push(arguments);
  }
  command("consent", granted && layer.length === 0 ? "default" : "update", {
    analytics_storage: granted ? "granted" : "denied",
    ad_storage: "denied", ad_user_data: "denied", ad_personalization: "denied",
  });
}
export function startContainer(id: string) {
  const w = window as ConsentLayer;
  if (id !== "G-E51L33EN2H" || location.origin !== "https://dracarolineaires.com.br" || location.pathname !== "/" || enabled) return;
  enabled = true;
  if (w.veanioGtm) return containerConsent(true);
  w.veanioGtm = [];
  containerConsent(true);
  w.veanioGtm.push({ "gtm.start": Date.now(), event: "gtm.js" });
  const tag = document.createElement("script");
  tag.async = true;
  tag.referrerPolicy = "no-referrer";
  tag.src = "https://www.googletagmanager.com/gtm.js?id=GTM-WXR226ZP&l=veanioGtm";
  document.head.appendChild(tag);
}
export function signalContainer(name: string) {
  if (enabled && actions.has(name)) (window as ConsentLayer).veanioGtm?.push({ event: name });
}
export function revokeContainer() {
  if (!enabled) return;
  enabled = false;
  containerConsent(false);
}
