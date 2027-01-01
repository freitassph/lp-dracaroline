import assert from 'node:assert/strict';
import { bookingSource, bookingUrl } from '../src/site.ts';
import { readFile, readdir } from 'node:fs/promises';

const outDir = new URL('../dist/', import.meta.url);
const read = path => readFile(new URL(path, outDir), 'utf8');
const binary = path => readFile(new URL(path, outDir));
const verificationFile = 'google742b2d6687b449d9.html';
const verificationSource = await readFile(new URL('../public/' + verificationFile, import.meta.url));
assert.ok(verificationSource.equals(await binary(verificationFile)), 'Arquivo de verificação deve ser copiado byte a byte.');
const htmlFiles = (await readdir(outDir, { recursive: true }))
  .filter(path => path.endsWith('.html') && path !== verificationFile)
  .sort();
const documents = new Map(await Promise.all(htmlFiles.map(async path => [path, await read(path)])));
const home = documents.get('index.html');

assert.ok(home, 'A home precisa estar no artefato.');
const canonical = home.match(/<link rel="canonical" href="([^"]+)"\s*\/>/)?.[1];
assert.equal(canonical, 'https://dracarolineaires.com.br/');
assert.match(home, /<meta name="robots" content="index, follow, max-image-preview:large"/);
assert.match(home, /<title>Psiquiatra em Campinas \| Dra\. Caroline Aires<\/title>/);
assert.match(home, /<meta name="description" content="[^"]*para adultos[^"]*Parque Taquaral/);
assert.match(home, /<h1[^>]*>Psiquiatra em<br[^>]*\/> <em>Campinas\.<\/em><\/h1>/);
const hero = home.match(/<section class="hero frame"[^]*?<\/section>/)?.[0];
assert.ok(hero, 'A abertura deve apresentar a consulta presencial em Campinas.');
assert.match(hero, /hero-kicker">[^<]*<span><\/span> Consulta particular para adultos/);
assert.match(hero, /class="hero-summary">Consulta presencial no <span class="office-name">Espaço Núr<\/span>, no Parque Taquaral\./);
assert.doesNotMatch(hero, /online|videochamada/i);
assert.match(hero, /href="#presencial">Ver endereço/);
assert.match(hero, /<source media="\(max-width: 480px\)" srcSet="\/assets\/caroline-aires-640\.webp"/i);
assert.ok((await binary('assets/caroline-aires-640.webp')).length < 32 * 1024);
assert.match(home, /href="#online"[^]*?Consulta online<small>Atendimento por vídeo/);
assert.match(home, /href="\/leituras\/primeira-consulta-psiquiatrica">Como se preparar para a primeira consulta/);
assert.match(home, /href="\/leituras\/consulta-psiquiatrica-online">Como se preparar para a consulta online/);
assert.match(home, /Como consultar horários em Campinas\?/);
assert.match(hero, /class="hero-care">Na primeira consulta, a Dra\. Caroline [^<]*saúde física[^<]*próximos passos\./);
assert.match(hero, /No WhatsApp, toque em Enviar\. Não precisa contar o motivo da consulta\./);
assert.doesNotMatch(home, /R\s*\$|\bBRL\b|"price(?:Range)?"\s*:|oitocentos reais/i,
  'O valor da consulta deve ficar com a recepção, inclusive nos metadados.');
assert.match(home, /Qual é o valor da consulta particular em Campinas\?/);
assert.match(home, /Se o WhatsApp não abrir, salve o número <span class="phone-number">\(19\) 99014-3494<\/span>/);
assert.match(home, /data-copy-phone="true" hidden="">Copiar número/);
assert.match(home, /class="hero-actions"><a[^>]*data-booking-mode="inPerson"[^>]*>Consultar valores e horários pelo WhatsApp</);
assert.match(home, /<address><strong>Espaço Núr<\/strong><br\s*\/>Rua Percílio Neto, 293/);
assert.match(home, /CRM-SP 166488 · RQE 104664/);
assert.equal(documents.size, 7, 'Home, três leituras, dois documentos legais e 404.');
assert.ok(documents.has('404.html'));

for (const [path, html] of documents) {
  assert.equal(Array.from(html.matchAll(/<h1\b/g)).length, 1, 'Um H1 em ' + path);
  assert.doesNotMatch(html, /<!-- SITE_(HEAD|BODY) -->|<(script|img)[^>]*\bsrc="https?:/i, path);
  if (path !== 'index.html') {
    assert.match(html, /<meta name="robots" content="noindex, follow"/, path);
    assert.doesNotMatch(html, /rel="canonical"/, path);
  }
  const references = html.matchAll(/(?:href|src)="(\/(?!\/)[^"#]+)(?:#[^"]*)?"/g);
  for (const [, reference] of references) {
    const target = reference === '/' ? 'index.html' : reference.slice(1);
    if (documents.has(target) || documents.has(target + '.html')) continue;
    await binary(target);
  }
}

const schemaJson = home.match(/<script type="application\/ld\+json">([\s\S]+?)<\/script>/)?.[1];
assert.ok(schemaJson);
const graph = JSON.parse(schemaJson)['@graph'];
const person = graph.find(item => item['@type'] === 'Person');
const office = graph.find(item => item['@type'] === 'Place');
const page = graph.find(item => item['@type'] === 'WebPage');
assert.equal(page.mainEntity['@id'], person['@id']);
assert.ok(person.sameAs.includes('https://www.instagram.com/dracarolineaires/'));
assert.equal(person.workLocation['@id'], office['@id']);
assert.equal(office.address.streetAddress, 'Rua Percílio Neto, 293');
for (const service of graph.filter(item => item['@type'] === 'Service')) {
  assert.equal(service.provider['@id'], person['@id']);
  assert.deepEqual(service.audience, { '@type': 'PeopleAudience', audienceType: 'Adultos' });
  assert.ok(home.includes(`id="${new URL(service.url).hash.slice(1)}"`));
}
assert.equal(graph.find(item => item.url === canonical + '#presencial').areaServed.name, 'Campinas');
assert.equal(graph.find(item => item.url === canonical + '#online').areaServed, undefined);

const texts = Array.from(home.matchAll(/href="(https:\/\/wa\.me\/[^"]+)"/g), ([, href]) => {
  const url = new URL(href);
  assert.equal(url.pathname, '/5519990143494');
  assert.deepEqual(Array.from(url.searchParams.keys()), ['text']);
  return url.searchParams.get('text');
});
assert.equal(texts.length, 4, 'Cabeçalho móvel, abertura e dois cartões de contato.');
assert.equal(texts[0], texts[1]);
assert.equal(texts[1], texts[2]);
assert.match(texts[0], /presencial.+Espaço Núr.+Campinas/);
assert.match(texts[3], /consulta online.+videochamada/);
const buttons = [...home.matchAll(/<a [^>]*data-booking-button="([^"]+)"[^>]*data-booking-mode="([^"]+)"/g)];
assert.deepEqual(buttons.map(([, button, mode]) => [button, mode]), [
  ['header', 'inPerson'], ['hero', 'inPerson'], ['contact_1', 'inPerson'], ['contact_2', 'online'],
]);
assert.match(home, /<header [^]*?data-booking-button="header"[^>]*>WhatsApp/);
for (const [path, html] of documents) {
  if (path !== 'index.html') {
    assert.doesNotMatch(html, /data-booking-button=/, path);
    assert.match(html, /header-action[^>]+href="\/#contato"/, path);
  }
}
assert.doesNotMatch([...documents.values()].join(''), /doctoralia|booking-dialog/i);
assert.equal(home.match(/data-booking-mode=/g)?.length, 4);
assert.equal(home.match(/<a [^>]*target="_blank"[^>]*data-booking-mode=/g)?.length, 4,
  'O WhatsApp deve abrir diretamente sem descartar eventos pendentes da página.');
assert.equal(home.match(/abre o WhatsApp em nova aba/g)?.length, 4);
assert.equal(home.match(/<a [^>]*href="https:\/\/wa\.me\/[^"]+" rel="noopener noreferrer" data-booking-mode=/g)?.length, 4);
assert.doesNotMatch(home, /<button[^>]*data-booking-mode/);
assert.match(home, /WhatsApp \(19\) 99014-3494\. A recepção confirma o agendamento/);
assert.match(home, /id="presencial"[^]*?data-booking-mode="inPerson">Pedir horários em Campinas/);
assert.match(home, /id="online"[^]*?data-booking-mode="online">Pedir horários online/);
assert.match(home, /A consulta só fica marcada após a confirmação do consultório\./);
assert.match(home, /header-action[^>]+href="#contato"/);
assert.match(home, /class="contact-grid" id="contato" tabindex="-1"/i);
for (const id of ['presencial', 'online']) {
  const card = home.split('id="' + id + '"')[1]?.split('</article>')[0];
  assert.ok(card && card.includes('data-booking-mode=') && card.includes('class="contact-detail"'));
  assert.ok(card.indexOf('class="contact-detail"') < card.indexOf('data-booking-mode='),
    'A instrução da modalidade deve vir antes do pedido de agendamento.');
}
assert.match(home, /A recepção informa o valor e os horários\./);
for (const [search, referrer, source, phrase] of [
  ['', '', 'site', 'Vim pelo site'],
  ['?utm_source=google&utm_medium=cpc&utm_term=PRIVATE', '', 'googleAds', 'anúncio'],
  ['?gclid=PRIVATE', '', 'googleAds', 'anúncio'],
  ['?utm_source=google&utm_medium=organic', '', 'google', 'pelo Google'],
  ['', 'https://www.google.com.br/search?q=PRIVATE', 'google', 'pelo Google'],
  ['', 'https://l.instagram.com/', 'instagram', 'Instagram'],
  ['?utm_source=instagram&utm_medium=social', '', 'instagram', 'Instagram'],
  ['?gclid=PRIVATE&utm_source=instagram', '', 'site', 'Vim pelo site'],
  ['?utm_source=google&utm_source=instagram&utm_medium=cpc', '', 'site', 'Vim pelo site'],
  ['', 'https://www.google.com.invalid/', 'site', 'Vim pelo site'],
  ['?utm_source=PRIVATE', '', 'site', 'Vim pelo site'],
]) {
  assert.equal(bookingSource(search, referrer), source);
  for (const mode of ['inPerson', 'online']) {
    const url = new URL(bookingUrl(mode, source));
    assert.equal(url.origin + url.pathname, 'https://wa.me/5519990143494');
    assert.deepEqual([...url.searchParams.keys()], ['text']);
    const text = url.searchParams.get('text');
    assert.ok(text.includes(phrase) && text.includes('valores e horários'));
    assert.match(text, mode === 'online' ? /consulta online/ : /presencial.+Campinas/);
    if (source === 'googleAds' && mode === 'inPerson') {
      assert.match(text, /primeira consulta presencial em Campinas/);
    }
    assert.doesNotMatch(text, /PRIVATE|utm_|gclid|https:|R\s*\$/);
  }
}
assert.match(home, /href="https:\/\/www\.google\.com\/maps\/dir\/\?api=1&amp;destination=Espa%C3%A7o%20N%C3%BAr/);

const sitemap = await read('sitemap.xml');
assert.deepEqual(Array.from(sitemap.matchAll(/<loc>([^<]+)<\/loc>/g), ([, url]) => url), [canonical]);
const robots = await read('robots.txt');
assert.match(robots, /User-agent: OAI-SearchBot\nAllow: \//);
assert.match(robots, /User-agent: GPTBot\nDisallow: \//);
assert.ok(robots.includes('Sitemap: ' + canonical + 'sitemap.xml'));
assert.ok((await read('llms.txt')).includes(canonical));

async function checkPng(path, width, height) {
  const data = await binary(path);
  assert.equal(data.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
  assert.equal(data.readUInt32BE(16), width);
  assert.equal(data.readUInt32BE(20), height);
}
assert.ok(home.includes(`property="og:image" content="${canonical}assets/og-caroline.png"`));
await checkPng('assets/og-caroline.png', 1200, 630);
await checkPng('apple-touch-icon.png', 180, 180);
const ico = await binary('favicon.ico');
assert.equal(ico.readUInt16LE(2), 1);
assert.equal(ico.readUInt16LE(4), 3);
assert.deepEqual([ico[6], ico[22], ico[38]], [16, 32, 48]);

const config = JSON.parse(await readFile(new URL('../vercel.json', import.meta.url), 'utf8'));
assert.notEqual(config.cleanUrls, true, 'A URL do arquivo de verificação precisa manter .html.');
assert.deepEqual(config.redirects[0], {
  source: '/',
  has: [{ type: 'host', value: 'dracaroline.vercel.app' }],
  destination: canonical,
  permanent: true,
}, 'A raiz do alias legado deve redirecionar explicitamente para a home oficial.');
assert.deepEqual(config.redirects[1], {
  source: '/:path*',
  has: [{ type: 'host', value: 'dracaroline.vercel.app' }],
  destination: canonical + ':path*',
  permanent: true,
}, 'O alias legado deve redirecionar permanentemente para a mesma rota do domínio oficial.');
assert.deepEqual(config.rewrites, [
  { source: '/privacidade', destination: '/privacidade.html' },
  { source: '/termos', destination: '/termos.html' },
  { source: '/leituras/:slug', destination: '/leituras/:slug.html' },
]);
assert.deepEqual(config.headers.find(rule => rule.source === '/' + verificationFile)?.headers, [
  { key: 'X-Robots-Tag', value: 'noindex' },
]);
const headers = Object.fromEntries(config.headers[0].headers.map(({ key, value }) => [key, value]));
assert.equal(headers['Referrer-Policy'], 'no-referrer');
assert.equal(headers['X-Content-Type-Options'], 'nosniff');
assert.match(headers['Content-Security-Policy'], /frame-ancestors 'none'/);
assert.match(headers['Content-Security-Policy'], /form-action 'none'/);
assert.doesNotMatch(headers['Content-Security-Policy'], /unsafe-inline|unsafe-eval/);

console.log('Artefato verificado em 7 rotas, WhatsApp direto por modalidade, origens, mapa, metadados, ícones e cabeçalhos.');
