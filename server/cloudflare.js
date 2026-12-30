import { measure } from './medicao.js';
import { codes } from './entrada.js';
import config from '../vercel.json' with { type: 'json' };

const host = 'dracarolineaires.com.br';
const preview = 'caroline-aires.freitaslab-comercial.workers.dev';
const add = 'INSERT INTO entradas (dia, campanha, total) VALUES (?, ?, 1) ON CONFLICT(dia,campanha) DO UPDATE SET total=total+1';
const query = 'SELECT campanha,total FROM entradas WHERE dia=?';

export function d1Counter(db) {
  return {
    async record(day, code) {
      await db.prepare(add).bind(day, code).run();
    },
    async report(day) {
      const { results } = await db.prepare(query).bind(day).all();
      const totals = Object.fromEntries(codes.map(code => [code, null]));
      for (const row of results) {
        if (!codes.includes(row.campanha) || !Number.isSafeInteger(row.total) || row.total < 1)
          throw new Error('Invalid aggregate');
        totals[row.campanha] = row.total;
      }
      return { versao: 2, dia: day, totais: totals };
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
    const response = await measure(request,ctx,{
      production: true, storage:d1Counter(env.DB), now:Date.now(), auditOrigin:url.origin,
    });
    if (response) return response;
    const route = url.pathname;
    if (route === '/') url.pathname = '/index.html';
    else if (/^\/(privacidade|termos|leituras\/[^/.]+)$/.test(route)) url.pathname += '.html';
    url.search = '';
    const asset = await env.ASSETS.fetch(new Request(url,request));
    const headers = new Headers(asset.headers);
    for (const {key,value} of config.headers[0].headers) headers.set(key,value);
    if (stage || route === config.headers[1].source || asset.status === 404)
      headers.set('X-Robots-Tag','noindex');
    headers.set('X-Caroline-Origin','workers');
    return new Response(asset.body,{status:asset.status,headers});
  },
};
