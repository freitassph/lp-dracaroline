import { auditResponse } from './medicao.js';
import { campaign, codes, dayBR } from './entrada.js';
import config from '../vercel.json' with { type: 'json' };

const host = 'dracarolineaires.com.br';
const preview = 'caroline-aires.freitaslab-comercial.workers.dev';
const add = 'INSERT INTO entradas (dia, campanha, total) VALUES (?, ?, 1) ON CONFLICT(dia,campanha) DO UPDATE SET total=total+1';
const query = 'SELECT campanha,total FROM entradas WHERE dia=?';

export function d1Counter(db) {
  return {
    async record(day, code, delivered) {
      // One transaction per navigation. The unprefixed series includes legacy requests.
      const outcome = (delivered ? 'html:' : 'other:') + day;
      await db.batch([db.prepare(add).bind(day, code), db.prepare(add).bind(outcome, code)]);
    },
    async report(day) {
      const { results } = await db.prepare(
        'SELECT dia,campanha,total FROM entradas WHERE dia IN (?,?,?)'
      ).bind(day, 'html:' + day, 'other:' + day).all();
      const totals = {}, responses = {};
      for (const code of codes) {
        const count = key => results.find(row => row.campanha === code && row.dia === key)?.total;
        const total = count(day) ?? null;
        const html = count('html:' + day) ?? 0;
        const other = count('other:' + day) ?? 0;
        if (html + other > (total ?? 0)) throw new Error('Inconsistent counter');
        totals[code] = total;
        responses[code] = html + other ? { html2xx: html, outras: other } : null;
      }
      if (results.some(r => !codes.includes(r.campanha) || !Number.isSafeInteger(r.total) || r.total < 1))
        throw new Error('Invalid aggregate');
      return { versao: 3, dia: day, totais: totals, respostas: responses };
    },
    async diagnostic() {
      // One atomic transaction. Synthetic key cannot match any civil date.
      const k = 'test-' + crypto.randomUUID();
      const statements = Array.from({length: 40}, () => db.prepare(add).bind(k,'p01'));
      const result = await db.batch([...statements, db.prepare(query).bind(k),
        db.prepare('DELETE FROM entradas WHERE dia=?').bind(k), db.prepare(query).bind(k)]);
      if (result[40].results[0]?.total !== 40 || result[42].results.length) throw new Error('Diagnostic failed');
    },
  };
}

function completeHtml(asset) {
  return !!asset?.ok && ![204, 205, 206].includes(asset.status) && !!asset.body &&
    asset.headers.get('content-length') !== '0' && !asset.headers.has('content-range') &&
    /^text\/html(?:\s*;|$)/i.test(asset.headers.get('content-type') || '') &&
    !/^attachment/i.test(asset.headers.get('content-disposition') || '');
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const stage = url.hostname === preview;
    if (!stage && url.hostname !== host && url.hostname !== 'www.' + host)
      return new Response(null, {status:404});
    const original = url.href;
    if (!stage) url.hostname = host;
    url.protocol = 'https:';
    url.pathname = url.pathname.replace(/^\/index(?:\.html)?$/, '/')
      .replace(/^\/(privacidade|termos|leituras\/[^/]+)\.html$/, '/$1')
      .replace(/(.)\/+$/, '$1');
    if (url.href !== original) return Response.redirect(url.href, 308);
    const now = Date.now();
    const storage = d1Counter(env.DB);
    const response = await auditResponse(request, { production:true, storage, now, auditOrigin:url.origin });
    if (response) return response;
    const route = url.pathname;
    if (route === '/') url.pathname = '/index.html';
    else if (/^\/(privacidade|termos|leituras\/[^/.]+)$/.test(route)) url.pathname += '.html';
    url.search = '';
    let asset;
    try {
      asset = await env.ASSETS.fetch(new Request(url,request));
    } finally {
      // Capture the request day even across midnight. Never wait on D1 to serve the page.
      try {
        const code = campaign(request);
        if (code) ctx.waitUntil(storage.record(dayBR(now), code, completeHtml(asset)).catch(() => {
          console.warn('Contagem de entrega indisponível');
        }));
      } catch {
        console.warn('Contagem de entrega não iniciada');
      }
    }
    const headers = new Headers(asset.headers);
    for (const {key,value} of config.headers[0].headers) headers.set(key,value);
    if (stage || route === config.headers[1].source || asset.status === 404)
      headers.set('X-Robots-Tag','noindex');
    headers.set('X-Caroline-Origin','workers');
    return new Response(asset.body,{status:asset.status,headers});
  },
};
