import dns from 'node:dns/promises';
import { isIP } from 'node:net';
import { sourceFor } from './config.js';

export function privateAddress(ip) {
  if (ip.includes(':')) return /^(::|fc|fd|fe8|fe9|fea|feb)/i.test(ip) || ip.toLowerCase().includes('ffff:');
  const n = ip.split('.').map(Number);
  return n[0] === 0 || n[0] === 10 || n[0] === 127 || n[0] >= 224 || (n[0] === 169 && n[1] === 254) || (n[0] === 172 && n[1] >= 16 && n[1] <= 31) || (n[0] === 192 && n[1] === 168) || (n[0] === 100 && n[1] >= 64 && n[1] <= 127);
}
export async function publicURL(value) {
  const u = new URL(value);
  if (u.protocol !== 'https:' || u.username || u.password || (u.port && u.port !== '443') || isIP(u.hostname) || !u.hostname.includes('.')) throw new Error('URL publik HTTPS diperlukan');
  const addresses = await dns.lookup(u.hostname, { all: true });
  if (!addresses.length || addresses.some(a => privateAddress(a.address))) throw new Error('Alamat jaringan lokal tidak diizinkan');
  return u;
}
export async function fetchLimited(url, { headers = {}, maxBytes = 6e6, timeout = 18000, kind = 'page', redirects = 0 } = {}) {
  const u = await publicURL(url);
  if (kind === 'page' && !sourceFor(u.href) && !['html.duckduckgo.com', 'search.brave.com'].includes(u.hostname)) throw new Error('Sumber tidak didukung');
  const res = await fetch(u, { redirect: 'manual', signal: AbortSignal.timeout(timeout), headers: { 'User-Agent': 'KosRadar/1.0 (personal housing research)', 'Accept-Language': 'id-ID,id;q=0.9,en;q=0.7', ...headers } });
  if (res.status >= 300 && res.status < 400) {
    await res.body?.cancel();
    if (redirects >= 4 || !res.headers.get('location')) throw new Error('Terlalu banyak pengalihan');
    return fetchLimited(new URL(res.headers.get('location'), url).href, { headers, maxBytes, timeout, kind, redirects: redirects + 1 });
  }
  if (!res.ok) { await res.body?.cancel(); throw new Error(`Sumber merespons HTTP ${res.status}${[401,403,429].includes(res.status) ? ' — perlu login, pembatasan akses, atau tunggu sebelum mencoba lagi' : ''}`); }
  const chunks = []; let size = 0;
  for await (const chunk of res.body) { size += chunk.length; if (size > maxBytes) throw new Error('Respons sumber terlalu besar'); chunks.push(chunk); }
  return { body: Buffer.concat(chunks), headers: res.headers, url: u.href };
}
export async function verifyImages(images) {
  const valid = [];
  // Keep enough photos for visual comparison while bounding network requests.
  for (const url of images.slice(0, 10)) {
    try {
      const { body, headers } = await fetchLimited(url, { kind: 'image', maxBytes: 8e6, timeout: 9000 });
      const magic = body.subarray(0,16);
      const bitmap = magic[0] === 0xff && magic[1] === 0xd8 || magic.subarray(1,4).toString() === 'PNG' || magic.subarray(0,4).toString() === 'RIFF' || magic.subarray(0,3).toString() === 'GIF' || magic.includes(Buffer.from('ftypavif'));
      if (/^image\//i.test(headers.get('content-type') || '') && body.length > 1000 && bitmap) valid.push(url);
    } catch {}
    if (valid.length >= 6) break;
  }
  return valid;
}
// Share links (maps.app.goo.gl) carry no place path; follow redirects to the full Maps URL.
export async function expandShortURL(value) {
  let url = value;
  for (let i = 0; i < 4 && /(^|\.)goo\.gl$/.test(new URL(url).hostname); i++) {
    const res = await fetch(await publicURL(url), { redirect: 'manual', signal: AbortSignal.timeout(10000) });
    await res.body?.cancel();
    const location = res.headers.get('location');
    if (!location) break;
    url = new URL(location, url).href;
  }
  return url;
}
