import { randomUUID } from 'node:crypto';
import * as cheerio from 'cheerio';
import { SOURCES, REGIONS, sourceFor, isDetailURL, canonicalURL, sourceSearchURL } from './config.js';
import { extractMamikos, extractGeneric, classify, finalize, parsePrice, parseFacilities } from './extract.js';
import { fetchLimited, verifyImages } from './network.js';

function readableError(e) {
  const message = String(e.message || e).replace(/\x1b\[[0-9;]*m/g, '').split('Call log:')[0].trim();
  if (/ERR_HTTP2_PROTOCOL_ERROR|fetch failed|ENOTFOUND|ECONN|ERR_CONNECTION/.test(message)) return 'Koneksi ke sumber gagal. Coba buka sumber di browser atau ulangi saat jaringan tersedia.';
  if (/Timeout|timeout|Timed out/.test(message)) return 'Sumber tidak selesai memuat dalam batas waktu. Coba buka sumber di browser, login bila diminta, lalu ulangi.';
  return message.slice(0, 600);
}

export class Scraper {
  constructor(store, browser) { this.store = store; this.browser = browser; this.active = null; this.cancelled = false; }
  save() { this.store.run(this.active); }
  log(source, status, message, url = '') { this.active.events.push({ time: new Date().toISOString(), source, status, message, url }); this.save(); }
  async discovery(source, region, limit) {
    if (this.browser.usesChrome?.(source)) return this.browser.discover(sourceSearchURL(source, region.search), source, limit);
    const domain = SOURCES.find(s => s.id === source).domain;
    const q = `site:${domain} kost ${region.name}`;
    const found = new Set();
    if (['facebook','maps','x','threads'].includes(source)) return this.browser.discover(sourceSearchURL(source, region.search), source, limit);
    if (source === 'olx') {
      try {
        const { body } = await fetchLimited(sourceSearchURL(source, region.name));
        const $ = cheerio.load(body.toString());
        $('a[href]').each((_,a) => { const u = new URL($(a).attr('href'), 'https://www.olx.co.id').href; if (isDetailURL(u, source)) found.add(u); });
        if (found.size) return [...found].slice(0,limit);
      } catch(e) { this.log(source,'info',readableError(e)); }
    }
    if (!process.env.BRAVE_SEARCH_API_KEY) {
      try { return await this.browser.discover(sourceSearchURL(source, region.name), source, limit); }
      catch (e) { this.log(source, 'info', `Pencarian sumber: ${readableError(e)} Mencoba indeks web publik.`); }
    }
    if (process.env.BRAVE_SEARCH_API_KEY) {
      const response = await fetch(`https://api.search.brave.com/res/v1/web/search?q=${encodeURIComponent(q)}&count=${Math.min(20,limit)}&country=ID&search_lang=id`, { headers: { 'X-Subscription-Token': process.env.BRAVE_SEARCH_API_KEY }, signal: AbortSignal.timeout(20000) });
      if (!response.ok) throw new Error(`Pencarian Brave gagal: HTTP ${response.status}`);
      const data = await response.json();
      for (const row of data.web?.results || []) if (isDetailURL(row.url, source)) found.add(row.url);
    } else {
      try {
        const result = await fetchLimited(`https://html.duckduckgo.com/html/?q=${encodeURIComponent(q)}`);
        const $ = cheerio.load(result.body.toString());
        if (/anomaly|challenge-form/.test(result.body.toString())) throw new Error('Mesin pencari meminta pemeriksaan manusia');
        $('a.result__a').each((_,a) => { let u = $(a).attr('href'); try { u = new URL(u, 'https://html.duckduckgo.com').searchParams.get('uddg') || u; if (isDetailURL(u,source)) found.add(u); } catch {} });
      } catch (e) { this.log(source,'info',`Penelusuran web: ${readableError(e)}`); }
    }
    if (found.size < 2 && process.env.BRAVE_SEARCH_API_KEY) {
      const search = sourceSearchURL(source,region.name);
      try { (await this.browser.discover(search,source,limit)).forEach(u => found.add(u)); }
      catch(e) { if (!found.size) throw e; }
    }
    if (!found.size) throw new Error('Tidak ada listing yang ditemukan. Periksa login / koneksi sumber, atau tambahkan URL detail melalui Dari link listing.');
    return [...found].slice(0,limit);
  }
  async collect(url) {
    const source = sourceFor(url);
    if (!isDetailURL(url,source)) throw new Error('Gunakan URL detail listing / posting, bukan halaman pencarian atau profil.');
    if (this.browser.usesChrome?.(source)) {
      const result = await this.browser.extract(url, source);
      return extractGeneric(result.html, url, result.snapshot);
    }
    let record, html;
    if (['mamikos','olx'].includes(source)) {
      try {
        html = (await fetchLimited(url)).body.toString();
        record = source === 'mamikos' ? extractMamikos(html,url) : extractGeneric(html,url);
      } catch (e) {
        if (/HTTP (403|429)/.test(e.message)) throw e;
      }
    }
    if (!record || !record.images.length || (source === 'olx' && !record.description)) {
      const result = await this.browser.extract(url,source);
      record = source === 'mamikos' ? extractMamikos(result.html,url) : extractGeneric(result.html,url,result.snapshot);
    }
    if (!record) throw new Error('Struktur detail belum dikenali. Tidak ada data yang disimpan.');
    return record;
  }
  async persist(record, region) {
    this.active.checked++;
    record.images = await verifyImages(record.images);
    // Area filter falls back to the region that was searched when the listing does not name one.
    if (region) record.searchRegion = region.id;
    const decision = classify(record);
    Object.assign(record, decision);
    const inserted = this.store.upsert(record);
    this.active[decision.status]++;
    if (inserted) this.active.added++;
    this.log(record.source, decision.status, `${record.title}: ${decision.reasons.join('; ') || 'Semua syarat tertulis pada listing; foto dapat diakses'}`,record.url);
  }
  async apiSearch(source, region) {
    const query = `kost ${region.name}`;
    if (source === 'x' && process.env.X_BEARER_TOKEN) {
      const params = new URLSearchParams({ query: `${query} has:images -is:retweet`, max_results: '20', expansions: 'attachments.media_keys', 'media.fields': 'url,type', 'tweet.fields': 'created_at' });
      const res = await fetch(`https://api.x.com/2/tweets/search/recent?${params}`,{headers:{Authorization:`Bearer ${process.env.X_BEARER_TOKEN}`},signal:AbortSignal.timeout(20000)});
      if (!res.ok) throw new Error(`X API: HTTP ${res.status}`);
      const data = await res.json();
      return (data.data || []).map(p => this.socialRecord(source,`https://x.com/i/status/${p.id}`,p.text,(data.includes?.media || []).filter(m => p.attachments?.media_keys?.includes(m.media_key) && m.type === 'photo').map(m=>m.url),p.created_at));
    }
    if (source === 'threads' && process.env.THREADS_ACCESS_TOKEN) {
      const params = new URLSearchParams({ q: query, search_type: 'RECENT', limit: '20', fields:'id,text,permalink,media_type,media_url,timestamp,children{media_type,media_url}' });
      const res = await fetch(`https://graph.threads.net/keyword_search?${params}`,{headers:{Authorization:`Bearer ${process.env.THREADS_ACCESS_TOKEN}`},signal:AbortSignal.timeout(20000)});
      if (!res.ok) throw new Error(`Threads API: HTTP ${res.status}`);
      const data=await res.json();
      return (data.data || []).map(p=>this.socialRecord(source,p.permalink,p.text,[...(p.media_type==='IMAGE'?[p.media_url]:[]),...(p.children?.data || []).filter(c=>c.media_type==='IMAGE').map(c=>c.media_url)],p.timestamp));
    }
    return null;
  }
  socialRecord(source,url,text,images,date) {
    const price=parsePrice(text), facilities=parseFacilities(text);
    return finalize({source,url,title:text.split('\n')[0].slice(0,120),description:text,address:text,...price,...facilities,images,evidence:{price:price.priceEvidence,facilities:text,gender:text},sourceUpdatedAt:date,available:null});
  }
  start(options) {
    if (this.active?.status === 'running') throw new Error('Pencarian masih berjalan');
    this.cancelled=false;
    this.active={id:randomUUID(),status:'running',startedAt:new Date().toISOString(),finishedAt:null,checked:0,matched:0,review:0,rejected:0,added:0,errors:0,options,events:[]};
    this.save();
    this.work(options).catch(e=>{ this.log('system','error',e.message); this.active.status='failed';this.active.finishedAt=new Date().toISOString();this.save(); });
    return this.active;
  }
  async work(options) {
    const seen=new Set();
    const handle=async (url,region)=>{
      if(this.cancelled || seen.has(canonicalURL(url))) return;
      seen.add(canonicalURL(url));
      try { await this.persist(await this.collect(url),region); }
      catch(e) { this.active.errors++;this.log(sourceFor(url),'error',readableError(e),url); }
      await new Promise(r=>setTimeout(r,900));
    };
    if (options.urls?.length) for (const url of options.urls) await handle(url);
    else for (const source of options.sources) {
      if(this.cancelled) break;
      for(const regionId of options.regions) {
        if(this.cancelled) break;
        const region=REGIONS.find(r=>r.id===regionId);
        this.log(source,'searching',`Mencari ${region.name}…`);
        try {
          const records=await this.apiSearch(source,region);
          if(records) { for(const record of records.slice(0,options.limit)) { if(this.cancelled)break; await this.persist(record,region); } }
          else { const urls=await this.discovery(source,region,options.limit); for(const url of urls) await handle(url,region); }
        } catch(e) { this.active.errors++;this.log(source,'error',`${region.name}: ${readableError(e)}`); if (/Login diperlukan|Akses dibatasi|captcha|HTTP (401|403|429)|Sumber meminta pemeriksaan manusia/i.test(e.message)) break; }
      }
    }
    this.active.status=this.cancelled?'cancelled':this.active.errors?'completed_with_errors':'completed';
    this.active.finishedAt=new Date().toISOString();this.save();
  }
}
