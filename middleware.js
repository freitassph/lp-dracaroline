import { next } from '@vercel/functions';
import { counter } from './server/entregas.js';
import { measure } from './server/medicao.js';

export const config = { matcher: ['/', '/api/entregas'], runtime: 'nodejs' };
const meter = counter();

export async function route(request, context, options) {
  return await measure(request, context, options) ?? next();
}

export default function middleware(request, context) {
  return route(request, context, {
    storage: meter, now: Date.now(),
    production: process.env.VERCEL_ENV === 'production' && Boolean(process.env.BLOB_READ_WRITE_TOKEN),
  });
}
