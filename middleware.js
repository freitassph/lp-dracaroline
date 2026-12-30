import { createPublicKey, verify } from 'node:crypto';
import { next } from '@vercel/functions';
import { campaign, counter, dayBR, validDay } from './server/entregas.js';

export const config = { matcher: ['/', '/api/entregas'], runtime: 'nodejs' };

const origin = 'https://dracarolineaires.com.br';
const publicKey = createPublicKey({
  format: 'der', type: 'spki',
  key: Buffer.from('MCowBQYDK2VwAyEAbImUy6DgTbdbg2aPJDqAJQ7/uE49fL1BABOTRkNBp6Y=', 'base64'),
});
const meter = counter();

function authorized(request, key, now) {
  const match = /^Bearer (\d{10})\.([\w-]{86})$/.exec(request.headers.get('authorization') || '');
  if (!match || Math.abs(Math.floor(now / 1000) - Number(match[1])) > 60) return false;
  const message = ['v1', request.method, request.url, match[1]].join('\n');
  return verify(null, Buffer.from(message), key, Buffer.from(match[2], 'base64url'));
}

function answer(status, data = {}) {
  return Response.json(data, { status, headers: {
    'cache-control': 'private, no-store', 'cdn-cache-control': 'no-store',
    'x-robots-tag': 'noindex, nofollow', 'x-content-type-options': 'nosniff',
  } });
}

export async function route(request, context, { storage, key, now, production }) {
  const url = new URL(request.url);
  const audit = url.pathname === '/api/entregas';
  const test = url.pathname === '/' && url.search === '?auditoria=verificar';
  if (audit || test) {
    if (!production || url.origin !== origin || request.method !== 'GET' || !authorized(request, key, now))
      return answer(404);
    try {
      if (test) {
        await storage.diagnostic();
        return answer(200, { leitura: true, escrita: true, limpeza: true });
      }
      const day = url.searchParams.get('dia');
      if (!validDay(day) || url.search !== '?dia=' + day || day > dayBR(now)) return answer(400);
      return answer(200, await storage.report(day));
    } catch {
      return answer(503, { indisponivel: true });
    }
  }

  // The static document always proceeds, including during a storage outage.
  if (production) {
    try {
      const code = campaign(request);
      if (code) {
        const day = dayBR(now);
        context.waitUntil(storage.record(day, code).catch(() => {
          console.warn('Contagem de entrega indisponível');
        }));
      }
    } catch {
      console.warn('Contagem de entrega não iniciada');
    }
  }
  return next();
}

export default function middleware(request, context) {
  return route(request, context, {
    storage: meter, key: publicKey, now: Date.now(),
    production: process.env.VERCEL_ENV === 'production' && Boolean(process.env.BLOB_READ_WRITE_TOKEN),
  });
}
