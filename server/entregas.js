import { BlobPreconditionFailedError, del, get, put } from '@vercel/blob';
import { randomUUID } from 'node:crypto';

const ORIGIN = 'https://dracarolineaires.com.br';
export const LIMIT = 28; // 2 campaigns × 31 days × 28 writes = at most 1,736 successful updates.
export const codes = ['p01', 'p02'];

const clock = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit',
});

export function dayBR(date) {
  return clock.format(date);
}

// Only an incoming top-level navigation. No referral, click ID, IP, cookie or URL in storage.
export function campaign(request) {
  const url = new URL(request.url);
  if (url.origin !== ORIGIN || url.pathname !== '/' || request.method !== 'GET') return;
  const h = request.headers;
  if (h.get('sec-fetch-mode') !== 'navigate' || h.get('sec-fetch-dest') !== 'document' ||
      !['cross-site', 'none'].includes(h.get('sec-fetch-site')) ||
      !h.get('accept')?.includes('text/html') || h.has('purpose') || h.has('sec-purpose') ||
      h.has('x-moz') || h.has('x-middleware-prefetch') || h.has('next-router-prefetch') ||
      /bot\b|spider|crawler|headless|adsbot|mediapartners|preview|lighthouse|pagespeed|facebookexternalhit/i.test(h.get('user-agent') || '')) return;
  function single(key) {
    const values = url.searchParams.getAll(key);
    return values.length === 1 ? values[0] : undefined;
  }
  if (single('utm_source') !== 'google' || single('utm_medium') !== 'cpc') return;
  const code = single('utm_campaign');
  if (codes.includes(code)) return code;
}

function path(day, code) {
  if (!validDay(day) || !codes.includes(code)) throw new Error('Invalid counter');
  return 'entregas/v1/' + day + '/' + code + '.json';
}

export function validDay(day) {
  if (!/^20\d{2}-\d{2}-\d{2}$/.test(day)) return false;
  const time = Date.parse(day + 'T00:00:00Z');
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === day;
}

export function counter(storage = { get, put, del }) {
  async function read(key, signal) {
    const value = await storage.get(key, { access: 'private', useCache: false, abortSignal: signal });
    if (value === null) return null;
    if (value.statusCode !== 200 || !value.blob.etag || value.blob.pathname !== key || value.blob.size > 64)
      throw new Error('Unexpected counter response');
    const data = await new Response(value.stream).json();
    if (!Number.isSafeInteger(data?.total) || data.total < 1 || data.total > LIMIT ||
        Object.keys(data).length !== 1) throw new Error('Unexpected counter data');
    return { total: data.total, etag: value.blob.etag };
  }

  async function increment(key) {
    const signal = AbortSignal.timeout(6500);
    for (let i = 0; i < 4; i++) {
      const current = await read(key, signal);
      if (current?.total === LIMIT) return;
      const total = (current?.total ?? 0) + 1;
      try {
        await storage.put(key, JSON.stringify({ total }), {
          access: 'private', contentType: 'application/json', addRandomSuffix: false, abortSignal: signal,
          ...(current ? { ifMatch: current.etag } : { allowOverwrite: false }),
        });
        return;
      } catch (error) {
        // Only retry a definite conflict. A timed-out write may already have succeeded.
        const conflict = error instanceof BlobPreconditionFailedError ||
          (!current && /already exists/i.test(error?.message ?? ''));
        if (!conflict || i === 3) throw error;
        await new Promise(resolve => setTimeout(resolve, 25 + Math.random() * 65));
      }
    }
  }

  return {
    record: (day, code) => increment(path(day, code)),
    async report(day) {
      const signal = AbortSignal.timeout(6500);
      const totals = await Promise.all(codes.map(async code => {
        const entry = await read(path(day, code), signal);
        return [code, entry?.total ?? null];
      }));
      return { dia: day, limite: LIMIT, totais: Object.fromEntries(totals) };
    },
    // Authenticated smoke test. The caller can never choose the key or mutate campaign data.
    async diagnostic() {
      const key = 'validacao/' + randomUUID() + '.json';
      try {
        await increment(key);
        await increment(key);
        if ((await read(key, AbortSignal.timeout(4000)))?.total !== 2) throw new Error('Wrong total');
      } finally {
        const item = await read(key, AbortSignal.timeout(4000));
        if (item) await storage.del(key, { ifMatch: item.etag, abortSignal: AbortSignal.timeout(4000) });
        if (await read(key, AbortSignal.timeout(4000))) throw new Error('Cleanup failed');
      }
    },
  };
}
