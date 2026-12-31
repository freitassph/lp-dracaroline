import { DatabaseSync } from 'node:sqlite';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import worker,{d1Counter} from '../server/cloudflare.js';
import {dayBR} from '../server/entrada.js';
import {deliverySummary} from '../server/summary.js';
const db = new DatabaseSync(':memory:');
db.exec(readFileSync('server/schema.sql','utf8'));
const DB = {
  prepare: sql => ({bind: (...args) => ({
    all: () => ({results:db.prepare(sql).all(...args)}),
    run: () => db.prepare(sql).run(...args),
  })}),
  batch: async list => {
    db.exec('BEGIN');
    try {
      const rows = list.map(s => s.all());
      db.exec('COMMIT');
      return rows;
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  },
};
const requests=[];
const html = {'content-type':'text/html; charset=utf-8'};
const env={DB,ASSETS:{fetch:async req => new Response(new URL(req.url).pathname,{headers:html})}};
const ctx={waitUntil:p=>requests.push(p)};
const root='https://dracarolineaires.com.br';
const get=(path,headers={})=>worker.fetch(new Request(root+path,{headers}),env,ctx);
try {
  const counter=d1Counter(DB);
  await counter.diagnostic();
  assert.equal(db.prepare('SELECT count(*) AS n FROM entradas').get().n,0);
  const headers={'sec-fetch-dest':'document','sec-fetch-mode':'navigate','sec-fetch-site':'cross-site',accept:'text/html'};
  const day=dayBR(Date.now());
  for(let i=0;i<40;i++){
    const res=await get('/?utm_source=google&utm_medium=cpc&utm_campaign=p01',headers);
    assert.equal(await res.text(),'/index.html');
    assert.match(res.headers.get('content-security-policy'),/frame-ancestors 'none'/);
  }
  await Promise.all(requests);
  assert.deepEqual(await counter.report(day),{versao:3,dia:day,totais:{p01:40,p02:null},
    respostas:{p01:{html2xx:40,outras:0},p02:null}});
  const paid = new Request(root+'/?utm_source=google&utm_medium=cpc&utm_campaign=p02',{headers});
  const withAsset = fetch => worker.fetch(paid,{DB,ASSETS:{fetch}},ctx);
  for(const [status,body,h] of [[503,'error',html],[404,'error',html],[200,'{}',{'content-type':'application/json'}],
    [204,null,html],[206,'fragment',html],[200,null,html],[304,null,html],[200,'',{...html,'content-length':'0'}]]) {
    const res=await withAsset(async()=>new Response(body,{status,headers:h}));
    assert.equal(res.status,status);
  }
  await assert.rejects(withAsset(async()=>{throw new Error('asset offline')}),/asset offline/);
  await Promise.all(requests);
  assert.deepEqual((await counter.report(day)).respostas.p02,{html2xx:0,outras:9});
  await withAsset(async()=>new Response('ok',{headers:html}));
  await get('/?utm_source=google&utm_medium=cpc&utm_campaign=p01&utm_campaign=p02',headers);
  await get('/?utm_source=google&utm_medium=cpc&utm_campaign=p01',{...headers,purpose:'prefetch'});
  await Promise.all(requests);
  assert.deepEqual(await counter.report(day),{versao:3,dia:day,totais:{p01:40,p02:10},
    respostas:{p01:{html2xx:40,outras:0},p02:{html2xx:1,outras:9}}});
  const old='2020-12-31';
  db.prepare('INSERT INTO entradas VALUES (?,?,?)').run(old,'p02',4);
  assert.equal((await counter.report(old)).respostas.p02,null);
  assert.deepEqual((await deliverySummary(DB,old,old)).linhas,
    [{id:'24659730903',pedidos:4,html:null,outras:null,semClasse:4,dias:1}]);
  await counter.record(old,'p02',true);
  assert.deepEqual((await counter.report(old)),{versao:3,dia:old,totais:{p01:null,p02:5},
    respostas:{p01:null,p02:{html2xx:1,outras:0}}});
  db.exec("CREATE TRIGGER fault BEFORE INSERT ON entradas WHEN NEW.dia LIKE 'html:%' BEGIN SELECT RAISE(ABORT,'offline'); END");
  const saved=console.warn;
  let alerts=0;
  try {
    console.warn=()=>alerts++;
    assert.equal(await (await withAsset(async()=>new Response('ok',{headers:html}))).text(),'ok');
    await Promise.all(requests);
    assert.equal(alerts,1);
    assert.equal((await counter.report(day)).totais.p02,10);
  } finally {console.warn=saved}
  assert.equal((await get('/api/entregas?dia=2026-12-29')).status,404);
  assert.equal(await (await get('/privacidade')).text(),'/privacidade.html');
  const before = db.prepare('SELECT total_changes() AS n').get().n;
  const report = await deliverySummary(DB,day,day);
  assert.deepEqual(report, {
    versao:1, dominio:'dracarolineaires.com.br', fuso:'America/Sao_Paulo', inicio:day, fim:day,
    linhas:[
      {id:'24655474451',pedidos:40,html:40,outras:0,semClasse:0,dias:1},
      {id:'24659730903',pedidos:10,html:1,outras:9,semClasse:0,dias:1},
    ],
  });
  assert.deepEqual((await deliverySummary(DB,old,old)).linhas,
    [{id:'24659730903',pedidos:5,html:1,outras:0,semClasse:4,dias:1}]);
  assert.deepEqual((await deliverySummary(DB,'2002-01-01','2002-01-02')).linhas,[]);
  for (const bad of [['2025-02-29',day],[day,'2002-01-01'],['2024-01-01','2025-01-01'],[null,day]]) {
    await assert.rejects(deliverySummary(DB,...bad));
  }
  assert.equal(db.prepare('SELECT total_changes() AS n').get().n,before);
  const invalid = {prepare:()=>({bind:()=>({all:async()=>({results:[
    {dia:day,campanha:'p01',total:1},{dia:'html:'+day,campanha:'p01',total:2},
  ]})})})};
  await assert.rejects(deliverySummary(invalid,day,day));
  assert.equal((await get('/api/entregas?inicio='+day+'&fim='+day)).status,404);
  assert.equal((await get('/termos.html?utm_campaign=p01')).headers.get('location'),root+'/termos?utm_campaign=p01');
  assert.equal((await worker.fetch(new Request('https://www.dracarolineaires.com.br/?x=1'),env,ctx)).headers.get('location'),root+'/?x=1');
  console.log('Worker e SQLite. p01 40/40 HTML, p02 1/10 HTML. 503, interrupção, legado, falha atômica e rotas verificados.');
}finally{db.close()}
