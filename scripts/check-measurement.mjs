import assert from 'node:assert/strict';
import { runInNewContext } from 'node:vm';
import { build } from 'vite';
import config from '../vercel.json' with { type: 'json' };

// Run the production tag adapter in memory. No browser profile, cookies or network.
const id = 'G-TEST1234';
const origin = 'https://dracarolineaires.com.br';
const pageDestination = 'AW-18627031589/WdF1CNjz-dAdEKXkh7JF';
const policy = config.headers.flatMap(rule => rule.headers).find(h => h.key === 'Content-Security-Policy').value;
const connections = policy.split(';').map(s => s.trim()).find(s => s.startsWith('connect-src ')).split(/\s+/);
assert.deepEqual(connections.filter(url => /googlesyndication|google\.com\/pagead|^https:\/\/www\.google\.com\/?$/.test(url)).sort(), [
  'https://pagead2.googlesyndication.com/ccm/collect',
  'https://pagead2.googlesyndication.com/pagead/conversion/18627031589/',
  'https://www.google.com/pagead/uconversion/18627031589/',
]);

function checkAdsView(events, count) {
  const views = events.filter(([, name]) => name === 'conversion');
  assert.equal(views.length, count);
  for (const [, , fields] of views) {
    assert.deepEqual({ ...fields }, {
      send_to: pageDestination, page_location: origin + '/', page_title: 'Página inicial',
      page_referrer: '', value: 0, currency: 'BRL', restricted_data_processing: true,
    });
  }
}
const result = await build({
  configFile: false, envFile: false, logLevel: 'silent',
  define: { 'import.meta.env.VITE_GA4_MEASUREMENT_ID': JSON.stringify(id) },
  build: { write: false, lib: { entry: 'src/analytics.ts', name: 'adapter', formats: ['iife'] } },
});
const { code } = result[0].output[0];

function simulate({ analytics = false, ads = false, path = '/', referrer = '', campaign = 'p01', host = origin, content = '' }) {
  const scripts = [];
  const location = {
    pathname: path, origin: host, hash: '',
    search: '?utm_source=google&utm_medium=cpc&utm_campaign=' + campaign + '&gclid=PRIVATE&utm_term=PRIVATE' + content,
    reload() { this.reloaded = true; },
  };
  const sandbox = {
    URL, URLSearchParams, location, window: {},
    history: { replaceState(_, __, url) {
      assert.equal(url, '/');
      location.search = '';
    } },
    document: {
      cookie: '', referrer,
      querySelector: selector => selector === '[data-home]' && path === '/',
      createElement: () => ({}),
      head: { append(script) {
        assert.equal(location.search, '');
        assert.equal(script.referrerPolicy, 'no-referrer');
        scripts.push(script.src);
      } },
    },
  };
  runInNewContext(code, sandbox);
  const { applyMeasurement, trackBookingClick } = sandbox.adapter;
  applyMeasurement({ analytics: false, ads: false }, true);
  trackBookingClick('header');
  assert.equal(sandbox.window.dataLayer, undefined);
  applyMeasurement({ analytics, ads }, true);
  applyMeasurement({ analytics, ads }, true);
  for (const button of ['header', 'hero', 'contact_1', 'contact_2', undefined, 'PRIVATE', 'toString']) {
    trackBookingClick(button);
  }
  const commands = Array.from(sandbox.window.dataLayer ?? [], args => Array.from(args));
  if (scripts.length) {
    const setup = commands.findIndex(([key]) => key === 'js');
    assert.ok(setup > 0);
    const beforeInit = commands.slice(0, setup);
    assert.deepEqual(beforeInit.filter(([key]) => key === 'consent').map(([, op]) => op), ['default', 'update']);
    const globals = beforeInit.find(([key]) => key === 'set')?.[1];
    assert.ok(globals);
    assert.doesNotMatch(JSON.stringify(globals), /campaign_|p01|p02/);
    assert.equal(globals.send_page_view, false, 'Suppress implicit GA views even when Ads initializes first');
    const adsSetup = commands.find(([key, destination]) => key === 'config' && destination.startsWith('AW-'));
    if (adsSetup) {
      assert.doesNotMatch(JSON.stringify(adsSetup), /campaign_|p01|p02/);
      assert.equal(adsSetup[2].send_page_view, false, 'Use the explicit secondary home action only');
    }
  }
  const events = commands.filter(([key]) => key === 'event');
  const configs = commands.filter(([key]) => key === 'config');
  checkAdsView(events, Number(configs.some(([, dest]) => dest.startsWith('AW-'))));
  assert.doesNotMatch(JSON.stringify(commands), /PRIVATE|wa\.me|5519990143494|utm_|gclid|videochamada|presencial|835334751499|836304981830/);
  const count = events.length;
  applyMeasurement({ analytics: false, ads: false }, true);
  trackBookingClick('hero');
  assert.equal((sandbox.window.dataLayer ?? []).filter(c => c[0] === 'event').length, count);
  if (scripts.length) assert.equal(location.reloaded, true);
  return { scripts, events, configs };
}

for (const settings of [{}, { ads: true, referrer: 'https://example.org/PRIVATE' },
  { analytics: true, ads: true, path: '/privacidade' }, { analytics: true, ads: true, host: 'https://preview.invalid' }]) {
  assert.deepEqual(simulate(settings), { scripts: [], events: [], configs: [] });
}
const adsOnly = simulate({ ads: true });
assert.equal(adsOnly.scripts.length, 1);
assert.match(adsOnly.configs[0][1], /^AW-/);
assert.equal(adsOnly.events.length, 1);
checkAdsView(adsOnly.events, 1);
for (const [creative, label] of [['835334751499', 'a1'], ['836304981830', 'a2'], ['PRIVATE', undefined]]) {
  for (const analytics of [false, true]) {
    const { configs, events } = simulate({ analytics, ads: true, content: '&utm_content=' + creative });
    const ga = configs.find(([, dest]) => dest === id);
    assert.equal(ga?.[2].campaign_content, analytics ? label : undefined);
    assert.equal(events[0]?.[2].campaign_content, analytics ? label : undefined);
    assert.equal(configs.find(([, dest]) => dest.startsWith('AW-'))[2].campaign_content, undefined);
  }
}
for (const campaign of ['p01', 'p02']) {
  for (const ads of [false, true]) {
    const { scripts, events, configs } = simulate({ analytics: true, ads, campaign });
    assert.equal(scripts.length, 1);
    assert.equal(configs.length, ads ? 2 : 1);
    const ga = configs.find(([, target]) => target === id)[2];
    assert.equal(ga.send_page_view, false);
    assert.equal(ga.campaign_name, campaign);
    assert.equal(ga.campaign_id, campaign === 'p01' ? '24655474451' : '24659730903');
    assert.equal(ga.campaign_source, 'google');
    assert.equal(ga.campaign_medium, 'cpc');
    assert.equal(events[0][1], 'page_view');
    assert.equal(events[0][2].button_id, undefined);
    checkAdsView(events, Number(ads));
    const clicks = events.slice(1).filter(([, name]) => name !== 'conversion');
    assert.deepEqual(clicks.map(([, , params]) => params.button_id), ['header', 'hero', 'contact_1', 'contact_2']);
    for (const [, name, params] of clicks) {
      assert.equal(name, 'booking_whatsapp_click');
      assert.deepEqual(Object.keys(params).sort(), ['button_id', 'page_location', 'page_referrer', 'page_title', 'send_to']);
    }
    // A hit must carry attribution even if the tag ignores the config defaults.
    assert.equal(events[0][2].campaign_source, 'google');
    assert.equal(events[0][2].campaign_medium, 'cpc');
    assert.equal(events[0][2].campaign_name, campaign);
    assert.equal(events[0][2].campaign_id, ga.campaign_id);
    for (const [, , fields] of events.filter(([, name]) => name !== 'conversion')) {
      assert.equal(fields.send_to, id);
      assert.equal(fields.page_location, origin + '/');
      assert.equal(fields.page_referrer, '');
    }
  }
}
// An additional opt-in must keep the original document, without a second view.
for (const first of ['ads', 'analytics']) {
  const scripts = [];
  const location = {
    origin, pathname: '/', hash: '',
    search: '?utm_source=google&utm_medium=cpc&utm_campaign=p01&utm_content=835334751499&gclid=PRIVATE',
    reload() { this.reloaded = true; },
  };
  const env = {
    window: {}, location, URL, URLSearchParams,
    history: { replaceState(_state, _title, url) { assert.equal(url, '/'); location.search = ''; } },
    document: {
      cookie: '', referrer: '', querySelector: s => s === '[data-home]',
      createElement: () => ({}), head: { append(script) { scripts.push(script.src); } },
    },
  };
  runInNewContext(code, env);
  const apply = env.adapter.applyMeasurement;
  apply({ analytics: first === 'analytics', ads: first === 'ads' }, true);
  assert.equal(location.search, '');
  const events = () => env.window.dataLayer.filter(c => c[0] === 'event' && c[1] === 'page_view');
  assert.equal(events().length, first === 'analytics' ? 1 : 0);
  checkAdsView(env.window.dataLayer.filter(c => c[0] === 'event'), Number(first === 'ads'));
  apply({ analytics: true, ads: true }, true);
  apply({ analytics: true, ads: true }, true);
  assert.equal(location.reloaded, undefined, 'Expanding consent must not reload a scrubbed URL');
  assert.equal(scripts.length, 1);
  assert.equal(events().length, 1);
  assert.equal(events()[0][2].campaign_name, 'p01');
  assert.equal(events()[0][2].campaign_content, 'a1');
  const configs = env.window.dataLayer.filter(c => c[0] === 'config');
  assert.equal(configs.length, 2);
  assert.doesNotMatch(JSON.stringify(configs.find(c => c[1].startsWith('AW-'))), /campaign_|p01|PRIVATE|a1/);
  assert.doesNotMatch(JSON.stringify(env.window.dataLayer), /PRIVATE|gclid|utm_|835334751499/);
  apply({ analytics: true, ads: false }, true);
  assert.equal(location.reloaded, true, 'Withdrawal should discard the old runtime');
  env.adapter.trackBookingClick('hero');
  const recorded = env.window.dataLayer.filter(c => c[0] === 'event');
  checkAdsView(recorded, 1);
  assert.equal(recorded.length, 2);
}
// Exercise active, obscured, off-screen and withdrawn states with no network.
function checkReady(visibility, analytics, navigation = 'navigate', campaign = 'p01') {
  const frames = new Map();
  const listeners = {};
  let nextId = 0;
  let covered = true;
  const hero = {
    hostname: 'wa.me', pathname: '/5519990143494',
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 240, height: 45 }),
    contains: node => node === hero,
  };
  const addEventListener = (name, listener, { signal }) => {
    listeners[name] = listener;
    signal.addEventListener('abort', () => delete listeners[name]);
  };
  const env = {
    location: { origin, pathname: '/', search: '?utm_source=google&utm_medium=cpc&utm_campaign=' + campaign, hash: '', reload() {} },
    history: { replaceState() { env.location.search = ''; } },
    performance: { getEntriesByType: name => name === 'navigation' && navigation ? [{ type: navigation }] : [] },
    window: { addEventListener }, AbortController, URL, URLSearchParams,
    requestAnimationFrame(fn) { frames.set(++nextId, fn); return nextId; },
    cancelAnimationFrame(key) { frames.delete(key); },
    document: {
      cookie: '', referrer: '', visibilityState: 'hidden', addEventListener,
      querySelector: s => s === '[data-home]' ? {} : s.includes('"hero"') ? hero : null,
      createElement: () => ({}), head: { append() {} },
      elementFromPoint: () => covered ? null : hero,
    },
  };
  runInNewContext(code, env);
  const apply = env.adapter.applyMeasurement;
  const events = () => (env.window.dataLayer ?? []).filter(e => e[0] === 'event');
  function paint() {
    const queue = Array.from(frames.values());
    frames.clear();
    for (const fn of queue) fn();
  }
  apply({ analytics, ads: false, visibility }, true);
  paint();
  assert.equal(events().length, Number(analytics));
  env.document.visibilityState = 'visible';
  listeners.visibilitychange?.();
  paint();
  if (analytics && visibility) {
    assert.deepEqual(Array.from(events(), e => e[1]), ['page_view', 'landing_ready']);
    assert.equal(events()[1][2].send_to, id);
    assert.equal(events()[1][2].entry_code, navigation === 'navigate' && ['p01','p02'].includes(campaign) ? campaign : undefined);
  }
  covered = false;
  for (let i = 0; i < 3; i++) {
    listeners.scroll?.();
    paint();
  }
  if (analytics && visibility) {
    assert.equal(events()[2][1], 'whatsapp_visible');
    assert.equal(events()[2][2].button_id, 'hero');
    assert.equal(events()[2][2].send_to, id);
    assert.doesNotMatch(JSON.stringify(events()), /wa\.me|5519990143494/);
  }
  const paidCode = visibility && navigation === 'navigate' && ['p01','p02'].includes(campaign) ? campaign : undefined;
  if (analytics && visibility) assert.equal(events()[2][2].entry_code, paidCode);
  env.adapter.trackBookingClick('hero');
  if (analytics) {
    const [,name,fields] = events().at(-1);
    assert.equal(name,'booking_whatsapp_click');
    assert.equal(fields.send_to,id);
    assert.equal(fields.button_id,'hero');
    assert.equal(fields.entry_code,paidCode);
    assert.doesNotMatch(JSON.stringify(fields),/wa\.me|utm_|PRIVATE|5519990143494/);
  }
  const expected = analytics ? (visibility ? 4 : 2) : 0;
  env.adapter.trackBookingClick('hero');
  assert.equal(events().length, expected);
  apply({ analytics: false, ads: false }, true);
  env.adapter.trackBookingClick('hero');
  paint();
  assert.equal(events().length, expected);
  assert.equal(frames.size, 0);
  assert.equal(Object.keys(listeners).length, 0);
}
for (const analytics of [false, true]) {
  for (const visibility of [false, true]) checkReady(visibility, analytics);
}
for (const nav of ['navigate','reload','back_forward','']) {
  for (const origin of ['p01','p02','PRIVATE','p01&utm_campaign=p01']) checkReady(true, true, nav, origin);
}
console.log('Medição local validada, incluindo consentimento anterior, visibilidade e revogação, sem rede.');
