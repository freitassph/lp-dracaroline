import { BlobPreconditionFailedError, del, get, put } from '@vercel/blob';
import { randomUUID } from 'node:crypto';

import { codes, validDay } from './entrada.js';
export { dayBR, campaign, codes, validDay } from './entrada.js';

function path(day, code) {
  if (!validDay(day) || !codes.includes(code)) throw new Error('Invalid counter');
  return 'entregas/v1/' + day + '/' + code + '.json';
}

export function counter(storage = { get, put, del }) {
  async function read(key, signal) {
    const value = await storage.get(key, { access: 'private', useCache: false, abortSignal: signal });
    if (value === null) return null;
    if (value.statusCode !== 200 || !value.blob.etag || value.blob.pathname !== key || value.blob.size > 64)
      throw new Error('Unexpected counter response');
    const data = await new Response(value.stream).json();
    if (!Number.isSafeInteger(data?.total) || data.total < 1 ||
        Object.keys(data).length !== 1) throw new Error('Unexpected counter data');
    return { total: data.total, etag: value.blob.etag };
  }

  async function increment(key, count = 1) {
    const signal = AbortSignal.timeout(6500);
    for (let i = 0; i < 4; i++) {
      const current = await read(key, signal);
      const total = (current?.total ?? 0) + count;
      if (!Number.isSafeInteger(total)) throw new Error('Invalid total');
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

  // Fallback only. Aggregate concurrent updates while preserving waitUntil and ETags.
  // The provider enforces the shared quota. No local per-day or per-campaign cap.
  const pending = new Map();
  function record(day, code) {
    const key = path(day, code);
    const prior = pending.get(key);
    if (prior && !prior.started) {
      prior.count++;
      return prior.done;
    }
    const batch = { count: 1, started: false };
    batch.done = (prior ? prior.done.catch(() => {}) : Promise.resolve()).then(() => {
      batch.started = true;
      return increment(key, batch.count);
    }).finally(() => {
      if (pending.get(key) === batch) pending.delete(key);
    });
    pending.set(key, batch);
    return batch.done;
  }

  return {
    record,
    async report(day) {
      const signal = AbortSignal.timeout(6500);
      const totals = await Promise.all(codes.map(async code => {
        const entry = await read(path(day, code), signal);
        return [code, entry?.total ?? null];
      }));
      return { versao: 2, dia: day, totais: Object.fromEntries(totals) };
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
