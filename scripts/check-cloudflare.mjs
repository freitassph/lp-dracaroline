import { DatabaseSync } from 'node:sqlite';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import worker,{d1Counter} from '../server/cloudflare.js';
const db = new DatabaseSync(':memory:');
db.exec(readFileSync('server/schema.sql','utf8'));
const DB = {
  prepare: sql => ({bind: (...args) => ({
    all: () => ({results:db.prepare(sql).all(...args)}),
    run: () => db.prepare(sql).run(...args),
  })}),
  batch: async list => list.map(s => s.all()),
};
const requests=[];
const env={DB,ASSETS:{fetch:async req => new Response(new URL(req.url).pathname)}};
const ctx={waitUntil:p=>requests.push(p)};
const root='https://dracarolineaires.com.br';
const get=(path,headers={})=>worker.fetch(new Request(root+path,{headers}),env,ctx);
try {
  const counter=d1Counter(DB);
  await counter.diagnostic();
  assert.equal(db.prepare('SELECT count(*) AS n FROM entradas').get().n,0);
  const headers={'sec-fetch-dest':'document','sec-fetch-mode':'navigate','sec-fetch-site':'cross-site',accept:'text/html'};
  for(let i=0;i<40;i++){
    const res=await get('/?utm_source=google&utm_medium=cpc&utm_campaign=p01',headers);
    assert.equal(await res.text(),'/index.html');
    assert.match(res.headers.get('content-security-policy'),/frame-ancestors 'none'/);
  }
  await Promise.all(requests);
  assert.equal(db.prepare('SELECT total FROM entradas').get().total,40);
  await counter.record('2026-12-31','p02');
  await counter.record('2027-01-01','p01');
  assert.equal((await counter.report('2026-12-31')).totais.p02,1);
  assert.equal((await counter.report('2027-01-01')).totais.p01,1);
  assert.equal((await get('/api/entregas?dia=2026-12-29')).status,404);
  assert.equal(await (await get('/privacidade')).text(),'/privacidade.html');
  assert.equal((await get('/termos.html?utm_campaign=p01')).headers.get('location'),root+'/termos?utm_campaign=p01');
  assert.equal((await worker.fetch(new Request('https://www.dracarolineaires.com.br/?x=1'),env,ctx)).headers.get('location'),root+'/?x=1');
  console.log('Worker, SQLite, isolamento, rotas e 40/40 entradas verificados.');
}finally{db.close()}
