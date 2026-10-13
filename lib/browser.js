import { chromium } from 'playwright';
import path from 'node:path';
import { SOURCES, isDetailURL, sourceFor } from './config.js';
import { publicURL } from './network.js';

export class Browser {
  constructor(dir) { this.dir = dir; this.context = null; this.headed = false; this.opening = null; }
  async get(headed = false) {
    if (this.opening) await this.opening;
    if (this.context && (!headed || this.headed)) return this.context;
    this.opening = (async () => {
      if (this.context) await this.context.close();
      this.headed = headed;
      this.context = await chromium.launchPersistentContext(path.join(this.dir, 'browser'), {
        channel: process.env.BROWSER_CHANNEL || 'chrome', headless: !headed,
        viewport: { width: 1365, height: 960 }, locale: 'id-ID', timezoneId: 'Asia/Jakarta',
      });
      this.context.on('close', () => { this.context = null; });
      // Refuse local network requests even if a remote page tries to navigate there.
      await this.context.route('**/*', async route => {
        const url = route.request().url();
        if (!url.startsWith('http')) return route.continue();
        try { await publicURL(url); return route.continue(); } catch { return route.abort(); }
      });
      return this.context;
    })();
    try { return await this.opening; } finally { this.opening = null; }
  }
  async login(source) {
    const s = SOURCES.find(s => s.id === source);
    if (!s) throw new Error('Sumber tidak dikenal');
    const context = await this.get(true);
    const page = await context.newPage();
    await page.goto(s.home, { waitUntil: 'domcontentloaded', timeout: 40000 });
  }
  async page(url) {
    if (!sourceFor(url)) throw new Error('Sumber URL tidak didukung');
    const context = await this.get();
    const page = await context.newPage();
    try {
      const response = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 40000 });
      if (response && [401,403,429].includes(response.status())) throw new Error(`Akses dibatasi (HTTP ${response.status()})`);
      await page.waitForTimeout(1600);
      return page;
    } catch (e) { await page.close(); throw e; }
  }
  async assertAccess(page) {
    const text = (await page.locator('body').innerText()).slice(0,12000);
    if (/verify (?:you are|you're) human|unusual traffic|automated queries|security check|konfirmasi bahwa Anda|captcha/i.test(text) || await page.locator('iframe[src*="captcha"],input[name="captcha"]').count()) throw new Error('Sumber meminta pemeriksaan manusia. Buka browser sumber dan selesaikan sendiri; scraper dihentikan untuk halaman ini.');
    if (/\/(?:login|i\/flow\/login|checkpoint)/.test(page.url())) throw new Error('Login diperlukan. Gunakan tombol Buka / login browser pada Sumber data.');
  }
  async discover(url, source, limit = 12) {
    const page = await this.page(url);
    try {
      await this.assertAccess(page);
      const links = new Set();
      if (source === 'mamikos') {
        // Mamikos renders clickable DIV cards, not anchors. Follow the same
        // room-card action as a visitor; do not guess room slugs from titles.
        await page.locator('[data-testid="kostRoomCard"]').first().waitFor({ state: 'visible', timeout: 20000 });
        const dismiss = page.getByRole('button', { name: 'Nanti Saja', exact: true });
        if (await dismiss.isVisible()) await dismiss.click();
        const cards = page.locator('[data-testid="kostRoomCard"]');
        for (let i = 0; i < Math.min(await cards.count(), 20) && links.size < limit; i++) {
          const card = cards.nth(i);
          const popupPromise = page.waitForEvent('popup', { timeout: 8000 }).catch(() => null);
          await card.click({ timeout: 8000 });
          const popup = await popupPromise;
          if (popup) {
            try { await popup.waitForLoadState('domcontentloaded', { timeout: 20000 }); if (isDetailURL(popup.url(), source)) links.add(popup.url()); }
            finally { await popup.close(); }
          } else if (isDetailURL(page.url(), source)) {
            links.add(page.url()); await page.goBack({ waitUntil: 'domcontentloaded' });
            await page.locator('[data-testid="kostRoomCard"]').first().waitFor({ state: 'visible', timeout: 20000 });
          }
        }
        if (!links.size) throw new Error('Kartu pencarian termuat, tetapi tidak ada tautan kos yang terbuka.');
        return [...links];
      }
      await page.locator('a[href]').first().waitFor({ state: 'attached', timeout: 15000 });
      for (let round = 0; round < 3; round++) {
        const urls = await page.locator('a[href]').evaluateAll(as => as.map(a => a.href));
        urls.filter(u => isDetailURL(u, source)).forEach(u => links.add(u));
        if (links.size >= limit) break;
        const feed = page.locator('[role="feed"]').first();
        if (await feed.count()) await feed.evaluate(el => el.scrollBy(0,1500));
        else await page.mouse.wheel(0,1400);
        await page.waitForTimeout(1100);
      }
      if (!links.size) throw new Error('Tidak ada tautan listing terbaca. Sumber mungkin meminta login, pencarian kosong, atau struktur halaman berubah.');
      return [...links].slice(0, limit);
    } finally { await page.close(); }
  }
  async extract(url, source) {
    const page = await this.page(url);
    try {
      await this.assertAccess(page);
      const snapshot = await page.evaluate(source => {
        let scope = document.querySelector('main') || document.querySelector('[role="main"]') || document.body;
        if (source === 'x') scope = document.querySelector('article[data-testid="tweet"]') || scope;
        if (source === 'facebook') scope = [...document.querySelectorAll('[role="dialog"]')].find(x => x.querySelector('h1')) || scope;
        const title = scope.querySelector('h1')?.innerText || document.querySelector('meta[property="og:title"]')?.content || '';
        let text;
        if (source === 'x') text = scope.querySelector('[data-testid="tweetText"]')?.innerText || '';
        else if (source === 'olx') text = [document.querySelector('[data-aut-id="itemPrice"]')?.innerText, document.querySelector('[data-aut-id="itemDescriptionContent"]')?.innerText].filter(Boolean).join('\n');
        else if (source === 'maps') text = scope.innerText.split(/Ulasan|Reviews/)[0];
        else if (source === 'facebook') {
          const heading = scope.querySelector('h1');
          const dialog = heading?.closest('[role="dialog"]');
          text = dialog ? dialog.innerText.split(/Informasi penjual|Seller information|Pilihan hari ini|Today's picks|Iklan serupa|Similar listings/)[0] : document.querySelector('meta[property="og:description"]')?.content || '';
        }
        else text = document.querySelector('meta[property="og:description"]')?.content || '';
        // Social feeds contain unrelated posts: only use their permalink metadata by default.
        const imageScope = source === 'x' ? scope.querySelector('[data-testid="tweetPhoto"]') : source === 'olx' ? document.querySelector('[data-aut-id="itemComponent"]') : source === 'maps' ? scope : source === 'facebook' ? scope.querySelector('h1')?.closest('[role="dialog"]') : null;
        const images = imageScope ? [...imageScope.querySelectorAll('img')].filter(i => i.naturalWidth >= 300 && i.naturalHeight >= 180 && !/profile|avatar/i.test(i.alt)).map(i => i.currentSrc || i.src) : [];
        const address = source === 'maps' ? document.querySelector('[data-item-id="address"]')?.innerText : document.querySelector('[data-aut-id="itemLocation"]')?.innerText;
        return { title, text: (text || '').slice(0,10000), images, address };
      }, source);
      return { html: await page.content(), snapshot };
    } finally { await page.close(); }
  }
  async close() { if (this.context) await this.context.close(); }
}
