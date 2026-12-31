import test from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, sign } from 'node:crypto';
import { BlobPreconditionFailedError } from '@vercel/blob';
import { campaign, counter, dayBR } from '../server/entregas.js';
import { route } from '../middleware.js';

const host = 'https://dracarolineaires.com.br';
const day = '2026-12-30';
const now = Date.parse(day + 'T18:20:00Z');
const source = '/?utm_source=google&utm_medium=cpc&utm_campaign=p01';
const visit = (query = source, headers = {}, method = 'GET') => new Request(new URL(query, host), {
  method, headers: { accept: 'text/html', 'sec-fetch-mode': 'navigate', 'sec-fetch-dest': 'document',
    'sec-fetch-site': 'cross-site', ...headers },
});

test('Campinas chega ao contador com o vínculo anterior ou o ID conferido, sem inferência em conflito', () => {
  assert.equal(campaign(visit()), 'p01');
  assert.equal(campaign(visit(source + '&utm_id=24655474451')), 'p01');
  assert.equal(campaign(visit(source.replace('p01', 'c-24655474451') + '&utm_id=24655474451')), 'p01');
  for (const extra of ['&utm_id=12345', '&utm_id=24655474451&utm_id=24655474451', '&fbclid=PRIVATE']) {
    assert.equal(campaign(visit(source + extra)), undefined);
  }
});

test('Sumaré é separada de Campinas no contador, inclusive com parâmetros conflitantes', () => {
  const sumare = source.replace('p01', 'p02');
  assert.equal(campaign(visit(sumare)), 'p02');
  assert.equal(campaign(visit(sumare + '&utm_id=24659730903')), 'p02');
  assert.equal(campaign(visit(source.replace('p01', 'c-24659730903') + '&utm_id=24659730903')), 'p02');
  for (const url of [source + '&utm_id=24659730903', sumare + '&utm_id=24655474451',
    sumare + '&utm_id=24659730903&utm_id=24659730903', sumare + '&utm_campaign=p02',
    source.replace('p01', 'c-24659730903'), source.replace('p01', 'constructor')]) {
    assert.equal(campaign(visit(url)), undefined);
  }
});

function fixture() {
  const items = new Map();
  let version = 0;
  const storage = {
    async get(key, options) {
      assert.equal(options.useCache, false);
      assert.equal(options.access, 'private');
      const item = items.get(key);
      if (!item) return null;
      return { stream: new Response(item.body).body, statusCode: 200,
        blob: { pathname: key, size: item.body.length, etag: item.etag } };
    },
    async put(key, body, options) {
      assert.equal(options.access, 'private');
      assert.equal(options.addRandomSuffix, false);
      const old = items.get(key);
      if (old && options.allowOverwrite === false) throw new Error('This blob already exists.');
      if (old && old.etag !== options.ifMatch) throw new BlobPreconditionFailedError();
      if (!old) assert.equal(options.allowOverwrite, false);
      items.set(key, { etag: String(++version), body });
    },
    async del(key, { ifMatch }) {
      assert.match(key, /^validacao\/[a-f0-9-]+\.json$/);
      assert.equal(items.get(key)?.etag, ifMatch);
      items.delete(key);
    },
  };
  return { items, storage };
}

test('qualifies only a new Google navigation to the official home', () => {
  assert.equal(campaign(visit(source + '&utm_content=123#contato')), 'p01');
  assert.equal(campaign(visit(source.replace('p01','p02'), { 'sec-fetch-site': 'none' })), 'p02');
  for (const query of ['/', '/?gclid=synthetic', source + '&utm_campaign=p01', source + '&utm_source=x',
    source + '&utm_medium=cpc', source.replace('p01','other'), source.replace('cpc','organic'),
    '/privacidade' + source, 'https://preview.example' + source]) assert.equal(campaign(visit(query)), undefined);
  for (const headers of [{purpose:'prefetch'}, { 'sec-purpose': 'prefetch;prerender' }, {accept:'image/*'},
    {'sec-fetch-mode':'cors'}, {'sec-fetch-dest':'iframe'}, {'sec-fetch-site':'same-origin'},
    {'sec-fetch-site':'same-site'}, {'user-agent':'AdsBot-Google'}, {'user-agent':'Googlebot/2.1'}])
    assert.equal(campaign(visit(source, headers)), undefined);
  for (const method of ['POST', 'HEAD']) assert.equal(campaign(visit(source, {}, method)), undefined);
  assert.equal(campaign(new Request(host + source)), undefined);
  assert.equal(dayBR(new Date('2026-12-31T02:59:59Z')), day);
  assert.equal(dayBR(new Date('2026-12-31T03:00:00Z')), '2026-12-31');
});

test('passes through immediately, persists only day, code and count, isolates preview', async () => {
  const {items, storage} = fixture();
  const meter = counter(storage);
  const opts = { production:true, storage:meter, now };
  const pending = [];
  const ctx = { waitUntil: job => pending.push(job) };
  const req = visit(source + '&gclid=synthetic&utm_term=synthetic', {cookie:'test=synthetic',referer:'https://example.com/'});
  for (const prod of [false, true]) {
    const res = await route(req,ctx,{ ...opts, production:prod });
    assert.equal(res.headers.get('x-middleware-next'),'1');
    assert.equal(res.headers.get('set-cookie'), null);
    assert.equal(pending.length, Number(prod));
  }
  await Promise.all(pending);
  assert.deepEqual([...items.keys()],['entregas/v1/2026-12-30/p01.json']);
  assert.equal([...items.values()][0].body,'{"total":1}');
  assert.deepEqual((await meter.report(day)).totais, {p01:1,p02:null});
  assert.deepEqual((await meter.report('2026-12-31')).totais, {p01:null,p02:null});
  let release;
  const delayed = new Promise(resolve => { release = resolve; });
  try {
    const res = await route(req,ctx,{...opts, storage:{record:() => delayed}});
    assert.equal(res.headers.get('x-middleware-next'),'1');
  } finally { release(); }
  const res = await route(req,ctx,{...opts, storage:{record:async () => {throw new Error('offline');}}});
  assert.equal(res.headers.get('x-middleware-next'),'1');
  await Promise.all(pending);
});

test('does not overwrite concurrent updates, retry uncertain writes or hide corrupt data', async () => {
  const {storage,items} = fixture();
  const meter = counter(storage);
  await Promise.all([1,2,3].map(() => meter.record(day,'p01')));
  await Promise.all([1,2,3].map(() => meter.record(day,'p01')));
  assert.equal((await meter.report(day)).totais.p01, 6);
  let calls = 0;
  const uncertain = counter({...storage,put:async () => {calls++;throw new Error('offline');}});
  await assert.rejects(uncertain.record(day,'p02'), /offline/);
  assert.equal(calls,1);
  items.values().next().value.body = '{"total":1,"unknown":true}';
  await assert.rejects(meter.report(day), /Unexpected/);
  await assert.rejects(meter.record(day,'p01'), /Unexpected/);
  assert.throws(() => meter.record(day,'bad'), /Invalid/);
});

test('does not truncate a day at 28, even across workers or the turn of the month', async () => {
  const {storage,items} = fixture();
  const meter = counter(storage);
  const last = '2026-12-31';
  const first = '2027-01-01';
  // Resume the existing daily format without migrating or resetting its value.
  items.set('entregas/v1/' + last + '/p01.json', {body:'{"total":27}',etag:'initial'});
  for (const n of [28,29]) {
    await meter.record(last,'p01');
    assert.equal((await meter.report(last)).totais.p01,n);
  }
  for (let i = 29; i < 40; i++) await meter.record(last,'p01');
  assert.deepEqual((await meter.report(last)).totais,{p01:40,p02:null});
  await Promise.all([meter, counter(storage), counter(storage)].map(m => m.record(last,'p01')));
  await meter.record(last,'p02');
  await meter.record(first,'p01');
  assert.deepEqual((await meter.report(last)).totais,{p01:43,p02:1});
  assert.deepEqual((await meter.report(first)).totais,{p01:1,p02:null});
  assert.equal(dayBR(Date.parse('2027-01-01T02:59:59Z')),last);
  assert.equal(dayBR(Date.parse('2027-01-01T03:00:00Z')),first);
});

test('coalesces a burst inside one worker without mixing campaign totals',async () => {
  const {storage} = fixture();
  let writes = 0;
  const meter = counter({...storage,put:async (...args) => {
    writes++;
    return storage.put(...args);
  }});
  await Promise.all(Array.from({length:100},(_,i) => meter.record(day,i < 60 ? 'p01':'p02')));
  assert.deepEqual((await meter.report(day)).totais,{p01:60,p02:40});
  assert.equal(writes,2);
});

test('does not replay a failed batch or drop the next one',async () => {
  const {storage} = fixture();
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  let started;
  const firstWrite = new Promise(resolve => { started = resolve; });
  let calls = 0;
  const meter = counter({...storage,put:async (...args) => {
    if (++calls === 1) {
      started();
      await gate;
      throw new Error('uncertain');
    }
    return storage.put(...args);
  }});
  const a = meter.record(day,'p01');
  await firstWrite;
  const b = meter.record(day,'p01');
  const c = meter.record(day,'p01');
  release();
  await assert.rejects(a,/uncertain/);
  await Promise.all([b,c]);
  assert.equal(calls,2);
  assert.equal((await meter.report(day)).totais.p01,2);
});

test('uses the provider quota across days and campaigns and reports an outage without a zero',async () => {
  const {storage} = fixture();
  let remaining = 2;
  const meter = counter({...storage,put:async (...args) => {
    if (!remaining) throw new Error('quota');
    remaining--;
    return storage.put(...args);
  },get:async (...args) => {
    if (!remaining) throw new Error('quota');
    return storage.get(...args);
  }});
  await meter.record('2026-12-31','p01');
  await meter.record('2026-12-31','p02');
  await assert.rejects(meter.record('2027-01-01','p01'),/quota/);
  await assert.rejects(meter.report('2027-01-01'),/quota/);
  remaining = 1;
  assert.deepEqual((await meter.report('2026-12-31')).totais,{p01:1,p02:1});
  assert.deepEqual((await meter.report('2027-01-01')).totais,{p01:null,p02:null});
});

const {privateKey, publicKey} = generateKeyPairSync('ed25519');
const reportPath = '/api/entregas?dia=' + day;
const probePath = '/?auditoria=verificar';
function signed(url, timestamp = now) {
  const seconds = Math.floor(timestamp / 1000);
  const message = 'v1\nGET\n' + host + url + '\n' + seconds;
  const signature = sign(null,Buffer.from(message),privateKey).toString('base64url');
  return visit(url,{authorization:'Bearer ' + seconds + '.' + signature});
}

test('private, day-bound, short-lived audit access with no cached reports',async () => {
  const {items,storage} = fixture();
  const meter = counter(storage);
  const opts = {production:true,storage:meter,key:publicKey,now};
  const request = signed(reportPath);
  const res = await route(request,{},opts);
  assert.equal(res.status,200);
  assert.match(res.headers.get('cache-control'),/no-store/);
  assert.deepEqual(await res.json(),{versao:2,dia:day,totais:{p01:null,p02:null}});
  for (const invalid of [visit(reportPath),visit(probePath),signed(reportPath,now-61000),
    signed(reportPath,now+61000),visit(reportPath.replace('30','29'),Object.fromEntries(request.headers)),
    visit(reportPath, {authorization:'Bearer nope'}),visit(reportPath,Object.fromEntries(request.headers),'POST')])
    assert.equal((await route(invalid,{},opts)).status,404);
  assert.equal((await route(request,{},{...opts,production:false})).status,404);
  for(const q of ['?dia=2026-02-31','?dia=2026-12-31','?dia=2026-12-30&dia=2026-12-30','?dia=all'])
    assert.equal((await route(signed('/api/entregas'+q),{},opts)).status,400);
  const down = await route(request,{},{...opts,storage:{report:async()=>{throw new Error('private');}}});
  assert.equal(down.status,503);
  assert.deepEqual(await down.json(),{indisponivel:true});
  assert.equal(items.size,0);
});

test('isolated diagnostic always removes its own data, including failure between writes',async () => {
  const {items,storage} = fixture();
  await counter(storage).record(day,'p02');
  const before = [...items];
  for (const fail of [true,false]) {
    let writes=0;
    const meter = counter({...storage,put:async (...args) => {
      writes++;
      if (fail && writes === 2) throw new Error('offline');
      return storage.put(...args);
    }});
    const res = await route(signed(probePath), {}, {production:true,storage:meter,key:publicKey,now});
    assert.equal(res.status,fail ? 503 : 200);
    assert.equal(writes,2);
    assert.deepEqual([...items],before);
  }
});
