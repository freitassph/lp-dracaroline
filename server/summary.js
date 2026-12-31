import { campaigns } from '../src/google-campaigns.js';
import { dayBR, validDay } from './entrada.js';

// Only the service binding uses this query. Never expose raw rows or arbitrary keys.
const windowQuery = `SELECT dia,campanha,total FROM entradas
  WHERE (dia BETWEEN ? AND ?) OR (dia BETWEEN ? AND ?) OR (dia BETWEEN ? AND ?)`;
function requireValid(ok) {
  if (!ok) throw new Error('Não foi possível conferir o agregado de entradas.');
}

export async function deliverySummary(db, inicio, fim) {
  requireValid(validDay(inicio) && validDay(fim) && inicio <= fim && fim <= dayBR(Date.now())
    && Date.parse(fim) - Date.parse(inicio) < 366 * 86400000);
  const { results } = await db.prepare(windowQuery)
    .bind(inicio, fim, 'html:' + inicio, 'html:' + fim, 'other:' + inicio, 'other:' + fim).all();
  requireValid(Array.isArray(results) && results.length <= 366 * campaigns.length * 3);
  const series = new Map(campaigns.map(c => [c.code, new Map()]));
  for (const { dia, campanha, total } of results) {
    const days = series.get(campanha);
    const [, kind = 'request', day] = /^(?:(html|other):)?(\d{4}-\d\d-\d\d)$/.exec(dia) || [];
    requireValid(days && validDay(day) && day >= inicio && day <= fim && Number.isSafeInteger(total) && total > 0);
    if (!days.has(day)) days.set(day, {});
    const entry = days.get(day);
    requireValid(!Object.hasOwn(entry, kind));
    entry[kind] = total;
  }
  const linhas = [];
  for (const { code, id } of campaigns) {
    const days = series.get(code);
    if (!days.size) continue;
    let pedidos = 0, html = 0, outras = 0;
    for (const { request, html: ok = 0, other = 0 } of days.values()) {
      requireValid(request >= ok + other);
      pedidos += request;
      html += ok;
      outras += other;
    }
    requireValid(Number.isSafeInteger(pedidos));
    const known = html + outras > 0;
    linhas.push({id, pedidos, html:known ? html : null, outras:known ? outras : null,
      semClasse:pedidos - html - outras, dias:days.size});
  }
  return {versao:1, dominio:'dracarolineaires.com.br', fuso:'America/Sao_Paulo', inicio, fim, linhas};
}
