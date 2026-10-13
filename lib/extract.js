import * as cheerio from 'cheerio';
import { createHash } from 'node:crypto';
import { canonicalURL, sourceFor, REGIONS } from './config.js';

export const clean = s => String(s || '').replace(/\s+/g, ' ').trim();

// Read a JSON literal embedded in a script without evaluating any site JavaScript.
export function embeddedJSON(html, name) {
  const match = new RegExp(`(?:var |let |const |window\\.)${name}\\s*=\\s*`).exec(html);
  if (!match) return null;
  const start = match.index + match[0].length;
  if (!'{['.includes(html[start])) return null;
  let depth = 0, string = false, escape = false;
  for (let i = start; i < html.length; i++) {
    const c = html[i];
    if (string) { if (escape) escape = false; else if (c === '\\') escape = true; else if (c === '"') string = false; }
    else if (c === '"') string = true;
    else if (c === '{' || c === '[') depth++;
    else if ((c === '}' || c === ']') && --depth === 0) {
      try { return JSON.parse(html.slice(start, i + 1)); } catch { return null; }
    }
  }
  return null;
}

export function money(value) {
  const t = String(value).toLowerCase().replace(/rp\.?\s*/g, '').trim();
  const unit = t.match(/(juta|jt|ribu|rb|k)\b/);
  const numeric = t.replace(/[^0-9.,]/g, '');
  if (!numeric) return null;
  let n = unit ? Number(numeric.replace(',', '.')) * (/juta|jt/.test(unit[1]) ? 1e6 : 1e3) : Number(numeric.replace(/[.,]/g, ''));
  return Number.isFinite(n) && n > 0 ? Math.round(n) : null;
}

export function parsePrice(text) {
  const values = [];
  const re = /(?:Rp\.?\s*\d[\d.,]*(?:\s*(?:juta|jt|ribu|rb|k)\b)?|\d+(?:[.,]\d+)?\s*(?:juta|jt|ribu|rb)\b)/gi;
  for (const m of text.matchAll(re)) {
    const tail = text.slice(m.index + m[0].length, m.index + m[0].length + 24);
    const before = text.slice(Math.max(0, m.index - 35), m.index);
    if (/^\s*(?:\/|per\s*)?\s*(?:hari|malam|minggu|tahun|day|night|week|year)/i.test(tail)) continue;
    if (/(?:deposit|jaminan|listrik|parkir|admin|token|laundry|diskon|potongan)\s*(?:[:=]|sebesar)?\s*$/i.test(before)) continue;
    const monthly = /^\s*(?:\/|per\s*)?\s*(?:bulan|bln|month)/i.test(tail) || /(?:bulanan|per bulan|per bln)\s*[:=]?\s*$/i.test(before);
    const n = money(m[0]);
    if (n) values.push({ value: n, monthly, evidence: clean(before + m[0] + tail) });
  }
  const amounts = [...new Set(values.map(v => v.value))];
  const explicit = values.filter(v => v.monthly);
  const chosen = explicit.length ? explicit : values;
  const unique = [...new Set(chosen.map(v => v.value))];
  return { price: unique.length === 1 ? unique[0] : null, pricePeriod: explicit.length ? 'month' : 'unknown', priceAmbiguous: amounts.length > 1, priceEvidence: chosen.map(v => v.evidence).slice(0, 4).join(' | ') };
}

export function parseFacilities(text) {
  const t = clean(text).toLowerCase();
  const negativeAC = /\b(?:non[ -]?ac|tanpa ac|tidak (?:ada |pakai )?ac|ac tidak (?:ada|tersedia))\b/.test(t);
  const hasAC = /\bac\b|air condition/.test(t.replace(/\b(?:non[ -]?ac|tanpa ac|tidak (?:ada |pakai )?ac|ac tidak (?:ada|tersedia))\b/g, ''));
  const bathIn = /\b(?:(?:kamar|kmr|k\.)\s*mandi|km|wc)\s*(?:di\s*)?(?:dalam|dlm|dalem)\b|private bathroom|en[ -]?suite/.test(t);
  const bathOut = /\b(?:(?:kamar|kmr|k\.)\s*mandi|km|wc)\s*(?:di\s*)?(?:luar|bersama|sharing)\b/.test(t);
  const negBath = /\b(?:tanpa|bukan|tidak (?:ada|tersedia))\s+(?:(?:kamar|kmr|k\.)\s*mandi|km|wc)\s*(?:dalam|dlm)\b/.test(t);
  const mixed = /\bcampur(?:an)?\b|\b(?:putra|pria|laki[ -]?laki)\s*(?:dan|&|\/|,|atau)\s*(?:putri|wanita|perempuan)\b/.test(t);
  const male = /\b(?:putra|pria|laki[ -]?laki|cowok|cowo)\b/.test(t);
  const female = /\b(?:putri|wanita|perempuan|cewek)\b/.test(t);
  const maleExcluded = /(?:tidak (?:untuk|menerima)|bukan untuk|dilarang)\s*(?:pria|putra|laki[ -]?laki)/.test(t);
  return { ac: negativeAC ? (hasAC ? null : false) : hasAC ? true : null,
    bathroom: negBath ? false : bathIn && bathOut ? null : bathIn ? true : bathOut ? false : null,
    gender: maleExcluded ? 'putri' : mixed ? 'campur' : male && !female ? 'putra' : female && !male ? 'putri' : 'unknown' };
}

export function locate(address) {
  const t = clean(address).toLowerCase();
  let region = REGIONS.find(r => r.id === 'cibubur' && /\bcibubur\b/.test(t));
  region ||= REGIONS.find(r => r.terms.some(term => t.includes(term)));
  if (!region) region = REGIONS.find(r => r.neighborhoods.some(term => t.includes(term)));
  if (!region) return { region: null, areaEligible: null };
  if (/cikarang|cibitung|tambun|cileungsi|jonggol|ciseeng|parung panjang|sawangan|bojong ?sari|cisauk/.test(t)) return { region: region.id, areaEligible: false };
  return { region: region.id, areaEligible: region.neighborhoods.length ? region.neighborhoods.some(n => t.includes(n)) || null : true };
}

function photos(values) {
  return [...new Set(values.filter(Boolean).map(v => typeof v === 'string' ? v : v.url || v.contentUrl).filter(u => {
    try { const x = new URL(u); return x.protocol === 'https:' && !x.username && !x.password && !/logo|avatar|profile|placeholder|default[-_]?image|icon|\/tags\/|\/user\//i.test(x.pathname); } catch { return false; }
  }))].slice(0, 20);
}

export const listingId = url => createHash('sha256').update(url).digest('hex').slice(0, 20);

export function finalize(record) {
  const url = canonicalURL(record.url);
  const location = locate(record.address || record.title);
  const imageList = photos(record.images || []);
  return { ...record, ...location, id: listingId(url), url, images: imageList,
    mapsURL: record.mapsURL || `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${record.title} ${record.address || ''}`)}`,
    mapsExact: !!record.mapsExact, fetchedAt: new Date().toISOString() };
}

export function extractMamikos(html, url) {
  const d = embeddedJSON(html, 'detail');
  if (!d?.room_title) return null;
  const facilities = [...(d.fac_room || []), ...(d.fac_bath || [])].join(', ');
  const typeText = `${({ 0: 'Kos Campur', 1: 'Kos Putra', 2: 'Kos Putri' })[d.gender] || ''} ${d.room_title}`;
  const info = parseFacilities(`${typeText}. ${facilities}`);
  // Explicit fields from the selected room type outrank marketing prose.
  info.ac = (d.fac_room || []).some(x => /^ac$/i.test(x)) ? true : info.ac;
  info.bathroom = (d.fac_bath || []).some(x => /mandi dalam/i.test(x)) && !(d.fac_bath || []).some(x => /mandi luar/i.test(x)) ? true : info.bathroom;
  if (/\b(?:wc|toilet|bab)\s*(?:di\s*)?luar\b/i.test(d.description || '')) info.bathroom = false;
  const photoRank = c => c.category === 'kamar' ? c.category_description === 'dalam-kamar' ? 0 : 1 : c.category === 'kamar mandi' ? 2 : 3;
  const gallery = [...(d.cards || [])].filter(c => c.type === 'image').sort((a,b) => photoRank(a)-photoRank(b));
  const variant = /non[ -]?ac|(?:tipe|type|kamar)\s+\w.{0,30}Rp|kamar mandi luar/i.test(d.description || '') && parsePrice(d.description || '').priceAmbiguous;
  const coords = Number.isFinite(d.latitude) && Number.isFinite(d.longitude);
  const monthlyFormat = d.price_title_formats?.price_monthly;
  const normalPrice = money(monthlyFormat?.price || '') || Number(d.price_monthly) || null;
  return finalize({ source: 'mamikos', url, title: clean(d.room_title), description: clean(d.description), address: clean(`${d.area_subdistrict}, ${d.area_city}`),
    price: normalPrice, pricePeriod: 'month', priceAmbiguous: !!variant, ...info,
    images: gallery.map(c => c.photo_url?.large || c.photo_url?.medium),
    mapsURL: coords ? `https://www.google.com/maps/search/?api=1&query=${d.latitude},${d.longitude}` : undefined, mapsExact: coords,
    evidence: { price: `Harga normal bulanan tipe kamar: Rp${normalPrice || '?'}${monthlyFormat?.discount_price ? `; promo bulan pertama Rp${monthlyFormat.discount_price} tidak dipakai untuk filter` : ''}${variant ? '; uraian menyebut beberapa varian — perlu dicek' : ''}`, facilities, gender: typeText },
    available: d.available_room === 0 ? false : null, sourceUpdatedAt: d.updated_at || null,
    locationNote: coords ? 'Koordinat dari listing; posisi dapat disamarkan oleh sumber.' : 'Maps menggunakan pencarian nama dan area.' });
}

export function extractGeneric(html, url, snapshot = {}) {
  const source = sourceFor(url);
  const $ = cheerio.load(html);
  const schemas = [];
  $('script[type="application/ld+json"]').each((_, el) => { try { const v = JSON.parse($(el).text()); schemas.push(...(Array.isArray(v) ? v : v['@graph'] || [v])); } catch {} });
  const entity = schemas.find(v => /Product|Hotel|LodgingBusiness|Apartment|RealEstateListing|SocialMediaPosting/.test(v['@type'])) || {};
  const title = clean(snapshot.title || entity.name || $('meta[property="og:title"]').attr('content') || $('h1').first().text());
  const desc = clean(snapshot.text || entity.description || $('[data-aut-id="itemDescriptionContent"]').text() || $('meta[property="og:description"]').attr('content') || $('meta[name="description"]').attr('content'));
  // Never parse navigation, related listings, comments, or search snippets as room evidence.
  const text = `${title}\n${desc}`;
  const address = typeof entity.address === 'string' ? entity.address : entity.address ? [entity.address.streetAddress, entity.address.addressLocality, entity.address.addressRegion].filter(Boolean).join(', ') : snapshot.address || title;
  const priceInfo = parsePrice(text);
  const images = [...(snapshot.images || []), ...(Array.isArray(entity.image) ? entity.image : entity.image ? [entity.image] : []), $('meta[property="og:image"]').attr('content')];
  return finalize({ source, url, title: title || 'Listing kos', description: desc, address: clean(address), ...priceInfo, ...parseFacilities(text), images,
    evidence: { price: priceInfo.priceEvidence || 'Harga bulanan belum tertulis jelas.', facilities: desc.slice(0, 1600), gender: text.slice(0, 500) },
    mapsURL: source === 'maps' ? url : undefined, mapsExact: source === 'maps', available: null,
    locationNote: source === 'maps' ? 'Tautan tempat dari Google Maps.' : 'Tautan Maps adalah pencarian nama dan area; periksa pin di sumber.' });
}

export function classify(record, maxPrice = 2500000) {
  const reject = [], review = [];
  if (!record.images?.length) reject.push('Tidak ada foto listing yang dapat diakses');
  if (record.available === false) reject.push('Kamar tercatat habis');
  if (record.price && record.pricePeriod === 'month' && record.price > maxPrice) reject.push('Harga melebihi Rp2,5 juta/bulan');
  if (record.ac === false) reject.push('Tidak ada AC');
  if (record.bathroom === false) reject.push('Kamar mandi di luar / bersama');
  if (record.gender === 'putri') reject.push('Khusus perempuan');
  if (record.areaEligible === false) reject.push('Di luar area perbatasan Jakarta');
  if (!record.price || record.pricePeriod !== 'month') review.push('Harga per bulan belum jelas');
  if (record.priceAmbiguous) review.push('Ada beberapa harga / varian kamar');
  if (record.ac == null) review.push('AC belum jelas');
  if (record.bathroom == null) review.push('Kamar mandi dalam belum jelas');
  if (!['putra','campur'].includes(record.gender)) review.push('Jenis penghuni belum jelas');
  if (record.areaEligible == null) review.push('Lokasi perbatasan belum jelas');
  return { status: reject.length ? 'rejected' : review.length ? 'review' : 'matched', reasons: reject.length ? reject : review };
}
