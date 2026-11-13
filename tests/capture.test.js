import test from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { capturePage } from '../chrome-extension/capture.js';

const chat = '<div role="dialog"><h1>Obrolan</h1><a href="/messages/t/123">Budi</a><p>Rahasia: transfer Rp1.500.000 ya</p></div>';
const listing = '<div role="main"><h1>Kos putra Tebet</h1><p>Rp2.000.000 / bulan. AC, kamar mandi dalam.</p>Informasi penjual<p>Nama penjual</p></div>';

test('Facebook capture skips the Messenger panel and fails closed without a listing', async t => {
  let browser;
  try { browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || 'chrome' }); }
  catch { return t.skip('Chrome tidak tersedia untuk Playwright'); }
  t.after(() => browser.close());
  const page = await browser.newPage();
  const capture = async html => { await page.setContent(`<meta property="og:title" content="Marketplace">${html}`); return (await page.evaluate(`(${capturePage})('facebook', 'extract')`)).snapshot; };

  const found = await capture(chat + listing);
  assert.equal(found.title, 'Kos putra Tebet');
  assert.match(found.text, /Rp2\.000\.000/);
  assert.doesNotMatch(found.text, /Rahasia|Nama penjual/);

  const none = await capture(chat);
  assert.equal(none.title, 'Marketplace');
  assert.doesNotMatch(JSON.stringify(none), /Rahasia|Budi|Obrolan/);
});
