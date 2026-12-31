import assert from 'node:assert/strict';
import { campaignFields } from '../src/attribution.ts';
import { bookingSource, bookingUrl } from '../src/site.ts';

const paid = { campaign_source: 'google', campaign_medium: 'cpc' };
const prefix = '?utm_source=google&utm_medium=cpc';
const cases = [
  ['', {}],
  ['?gclid=PRIVATE', paid],
  ['?gbraid=PRIVATE', paid],
  ['?wbraid=PRIVATE', paid],
  ['?gclid=', {}],
  ['?utm_campaign=p01', {}],
  [prefix, paid],
  ['?utm_source=google&utm_medium=email', {}],
  ['?utm_source=google&utm_medium=', {}],
  ['?utm_source=instagram&utm_medium=cpc', {}],
  ['?utm_source=google&utm_medium=organic', { campaign_source: 'google', campaign_medium: 'organic' }],
  [prefix + '&utm_campaign=PRIVATE', paid],
  [prefix + '&utm_campaign=p01&utm_campaign=p02', paid],
  [prefix + '&fbclid=PRIVATE', {}],
  [prefix + '&utm_source=google', {}],
  [prefix + '&utm_medium=organic', {}],
  ['?gclid=PRIVATE&utm_source=instagram', {}],
  ['?utm_source=google&gclid=PRIVATE&utm_medium=organic', {}],
  ['?utm_source=google&utm_campaign=p01', { campaign_source: 'google', campaign_medium: 'organic' }],
  ['?utm_source=instagram&utm_medium=paid_social&utm_campaign=p01', { campaign_source: 'instagram', campaign_medium: 'paid_social' }],
  ['?utm_source=constructor', {}],
];
for (const [code, id] of [['p01', '24655474451'], ['p02', '24659730903']]) {
  const query = prefix + '&utm_campaign=' + code + '&gclid=PRIVATE&utm_term=PRIVATE';
  const expected = { ...paid, campaign_name: code, campaign_id: id };
  cases.push([query, expected], [query + '&utm_id=' + id, expected],
    [prefix + '&utm_campaign=c-' + id + '&utm_id=' + id, expected],
    [prefix + '&utm_campaign=c-' + id, paid],
    [query + '&utm_id=' + id + '&utm_id=' + id, paid]);
  const url = bookingUrl('inPerson', bookingSource(query, ''));
  assert.doesNotMatch(url, /PRIVATE|p01|p02|utm_|gclid/);
}
const campinas = { ...paid, campaign_name: 'p01', campaign_id: '24655474451' };
const p01 = prefix + '&utm_campaign=p01';
cases.push([p01 + '&utm_id=24655474451', campinas],
  [prefix + '&utm_campaign=c-24655474451&utm_id=24655474451', campinas],
  [p01 + '&utm_id=PRIVATE', paid],
  [p01 + '&utm_id=24655474451&utm_id=24655474451', paid],
  [prefix + '&utm_campaign=p02&utm_id=24655474451', paid],
  [prefix + '&utm_campaign=p01&utm_id=24659730903', paid],
  [prefix + '&utm_campaign=c-24659730903&utm_id=24655474451', paid],
  [prefix + '&utm_campaign=constructor', paid],
  ['?utm_source=meta', {}],
  ['?utm_source=meta&utm_medium=paid_social&utm_id=PRIVATE', { campaign_source: 'meta', campaign_medium: 'paid_social' }]);
for (const [creative, label] of [['835334751499', 'a1'], ['836304981830', 'a2']]) {
  const suffix = '&utm_content=' + creative;
  const query = p01 + suffix + '&gclid=PRIVATE&utm_term=PRIVATE';
  cases.push([query, { ...campinas, campaign_content: label }]);
  cases.push([prefix + '&utm_campaign=p02' + suffix, { ...paid, campaign_name: 'p02', campaign_id: '24659730903' }]);
  cases.push([p01 + suffix + suffix, campinas]);
  cases.push([prefix + suffix, paid]);
  cases.push([p01 + suffix + '&fbclid=PRIVATE', {}]);
  for (const mode of ['inPerson', 'online']) {
    const url = bookingUrl(mode, bookingSource(query, ''));
    assert.equal(url, bookingUrl(mode, 'googleAds'));
    assert.ok(!url.includes(creative));
  }
}
for (const input of ['PRIVATE', '835334751499X', '{creative}', 'constructor', 'a1', '', '123']) {
  cases.push([p01 + '&utm_content=' + input, campinas]);
}
for (const [search, expected] of cases) assert.deepEqual(campaignFields(search), expected, search);
console.log('Atribuição validada em %d cenários.', cases.length);
