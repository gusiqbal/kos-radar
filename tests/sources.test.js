import test from 'node:test';
import assert from 'node:assert/strict';
import dns from 'node:dns/promises';
import { SOURCES, sourceFor, isDetailURL, sourceSearchURL } from '../lib/config.js';
import { sourceForURL, isDetail, validTask } from '../chrome-extension/policy.js';
import { Scraper } from '../lib/scraper.js';
import { expandShortURL } from '../lib/network.js';

const detail = { mamikos: 'https://mamikos.com/room/kos-a', olx: 'https://www.olx.co.id/item/kos-iid-1', facebook: 'https://www.facebook.com/marketplace/item/1', maps: 'https://www.google.com/maps/place/Kos+A', x: 'https://x.com/u/status/1', threads: 'https://www.threads.com/@u/post/abc' };
const aliases = { x: 'https://twitter.com/u/status/1', threads: 'https://www.threads.net/@u/post/abc', facebook: 'https://m.facebook.com/marketplace/item/1', maps: 'https://maps.google.com/maps/place/Kos+A' };
const snapshot = { title: 'Kos putra Jakarta Selatan', text: 'Rp2 juta / bulan. AC dan kamar mandi dalam.', images: ['https://example.com/room.jpg'] };
const scraper = browser => { const s = new Scraper({ run() {} }, browser); s.active = { events: [] }; return s; };
const env = (t, key, value) => { process.env[key] = value; t.after(() => delete process.env[key]); };
const respond = (body, headers = {}) => new Response(body, { headers: { 'content-type': 'text/html', ...headers } });

test('every configured source has a detail URL, alias and search URL the extension also accepts', () => {
  assert.deepEqual(SOURCES.map(s => s.id), Object.keys(detail));
  for (const [source, url] of Object.entries({ ...detail, ...aliases })) {
    assert.equal(sourceFor(url), source, url);
    assert.equal(isDetailURL(url, source), true, url);
    if (source === 'mamikos') continue;
    assert.equal(sourceForURL(url), source, `extension: ${url}`);
    assert.equal(isDetail(url, source), true, `extension: ${url}`);
    assert.equal(validTask({ type: 'extract', source, url }), true, url);
    assert.equal(validTask({ type: 'discover', source, url: sourceSearchURL(source, 'Jakarta Selatan') }), true, `discover ${source}`);
  }
});

test('Chrome mode collects a listing record for every non-Mamikos source', async () => {
  for (const source of ['olx', 'facebook', 'maps', 'x', 'threads']) {
    const r = await scraper({ usesChrome: () => true, extract: async () => ({ html: '', snapshot }) }).collect(detail[source]);
    assert.equal(r.source, source);
    assert.equal(r.price, 2000000);
    assert.equal(r.ac, true);
    assert.equal(r.images.length, 1);
  }
});

test('Mamikos collect uses public HTTP JSON without a browser', async t => {
  t.mock.method(dns, 'lookup', async () => [{ address: '93.184.216.34', family: 4 }]);
  const d = { room_title: 'Kos Mamikos', gender: 0, area_subdistrict: 'Tebet', area_city: 'Jakarta Selatan', price_monthly: 1800000, fac_room: ['AC'], fac_bath: ['K. Mandi Dalam'], cards: [{ type: 'image', category: 'kamar', photo_url: { large: 'https://static.mamikos.com/a.jpg' } }] };
  t.mock.method(globalThis, 'fetch', async () => respond(`<script>var detail = ${JSON.stringify(d)};</script>`));
  const r = await scraper({ extract: async () => assert.fail('browser must not be used') }).collect(detail.mamikos);
  assert.equal(r.price, 1800000);
  assert.equal(r.gender, 'campur');
});

test('OLX discovery reads public search anchors over HTTP', async t => {
  t.mock.method(dns, 'lookup', async () => [{ address: '93.184.216.34', family: 4 }]);
  t.mock.method(globalThis, 'fetch', async () => respond('<a href="/item/kos-iid-1">a</a><a href="/item/kos-iid-2">b</a><a href="/profile/9">p</a>'));
  const urls = await scraper({}).discovery('olx', { name: 'Jakarta Selatan', search: 'Jakarta Selatan' }, 5);
  assert.deepEqual(urls, ['https://www.olx.co.id/item/kos-iid-1', 'https://www.olx.co.id/item/kos-iid-2']);
});

test('browser discovery failure falls back to DuckDuckGo results', async t => {
  t.mock.method(dns, 'lookup', async () => [{ address: '93.184.216.34', family: 4 }]);
  t.mock.method(globalThis, 'fetch', async () => respond(`<a class="result__a" href="/l/?uddg=${encodeURIComponent(detail.mamikos)}">r</a>`));
  const s = scraper({ discover: async () => { throw new Error('Timeout'); } });
  assert.deepEqual(await s.discovery('mamikos', { name: 'Jakarta Selatan', search: 'Jakarta Selatan' }, 5), [detail.mamikos]);
});

test('Brave Search API is used when a key is configured', async t => {
  env(t, 'BRAVE_SEARCH_API_KEY', 'test-key');
  t.mock.method(globalThis, 'fetch', async url => { assert.match(String(url), /api\.search\.brave\.com/); return Response.json({ web: { results: [{ url: detail.mamikos }, { url: 'https://mamikos.com/room/kos-b' }] } }); });
  const urls = await scraper({}).discovery('mamikos', { name: 'Jakarta Selatan', search: 'Jakarta Selatan' }, 5);
  assert.deepEqual(urls, [detail.mamikos, 'https://mamikos.com/room/kos-b']);
});

test('X and Threads official APIs return records with photos', async t => {
  env(t, 'X_BEARER_TOKEN', 'x');
  env(t, 'THREADS_ACCESS_TOKEN', 't');
  t.mock.method(globalThis, 'fetch', async url => Response.json(String(url).includes('api.x.com')
    ? { data: [{ id: '7', text: snapshot.text, attachments: { media_keys: ['m'] } }], includes: { media: [{ media_key: 'm', type: 'photo', url: 'https://pbs.twimg.com/a.jpg' }] } }
    : { data: [{ permalink: detail.threads, text: snapshot.text, media_type: 'CAROUSEL_ALBUM', children: { data: [{ media_type: 'IMAGE', media_url: 'https://cdn.threads.net/a.jpg' }] } }] }));
  const s = scraper({});
  const [x] = await s.apiSearch('x', { name: 'Jakarta Selatan' });
  const [th] = await s.apiSearch('threads', { name: 'Jakarta Selatan' });
  assert.equal(x.url, 'https://x.com/i/status/7');
  assert.deepEqual(x.images, ['https://pbs.twimg.com/a.jpg']);
  assert.deepEqual(th.images, ['https://cdn.threads.net/a.jpg']);
  assert.equal(th.price, 2000000);
});

test('maps.app.goo.gl share links expand to an importable Maps place URL', async t => {
  t.mock.method(dns, 'lookup', async () => [{ address: '93.184.216.34', family: 4 }]);
  t.mock.method(globalThis, 'fetch', async () => new Response(null, { status: 302, headers: { location: detail.maps + '?g_st=ic' } }));
  const url = await expandShortURL('https://maps.app.goo.gl/AbC123');
  assert.equal(url, detail.maps + '?g_st=ic');
  assert.equal(isDetailURL(url, 'maps'), true);
  assert.equal(validTask({ type: 'extract', source: 'maps', url }), true);
  assert.equal(await expandShortURL(detail.olx), detail.olx);
  assert.equal(fetch.mock.callCount(), 1);
});
