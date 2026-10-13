import fs from 'node:fs';
import path from 'node:path';
import { randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { sourceFor, isDetailURL, canonicalURL } from './config.js';

export class ChromeBridge {
  constructor(dir, { timeout = 90000 } = {}) {
    this.file = path.join(dir, 'chrome-bridge.json');
    fs.mkdirSync(dir, { recursive: true });
    this.settings = fs.existsSync(this.file) ? JSON.parse(fs.readFileSync(this.file, 'utf8')) : { mode: 'chrome', token: randomBytes(32).toString('hex') };
    this.save(); this.timeout = timeout; this.jobs = new Map(); this.lastSeen = 0;
  }
  save() { fs.writeFileSync(this.file, JSON.stringify(this.settings), { mode: 0o600 }); fs.chmodSync(this.file, 0o600); }
  authorized(token) {
    if (typeof token !== 'string') return false;
    const a = Buffer.from(token), b = Buffer.from(this.settings.token);
    return a.length === b.length && timingSafeEqual(a, b);
  }
  status() { return { mode: this.settings.mode, connected: Date.now() - this.lastSeen < 15000, lastSeen: this.lastSeen || null }; }
  setMode(mode) {
    if (!['chrome', 'playwright'].includes(mode)) throw new Error('Mode browser tidak valid');
    this.cancel(); this.settings.mode = mode; this.save();
  }
  rotate() { this.cancel(); this.settings.token = randomBytes(32).toString('hex'); this.lastSeen = 0; this.save(); }
  request(type, url, source, limit = 12) {
    if (!['discover', 'extract'].includes(type) || sourceFor(url) !== source || source === 'mamikos') return Promise.reject(new Error('Tugas Chrome tidak valid'));
    if (type === 'extract' && !isDetailURL(url, source)) return Promise.reject(new Error('URL detail tidak valid'));
    if (!this.status().connected) return Promise.reject(new Error('Chrome normal belum terhubung. Buka penghubung ekstensi Kos Radar dan tekan Hubungkan.'));
    return new Promise((resolve, reject) => {
      const id = randomUUID();
      const timer = setTimeout(() => { this.jobs.delete(id); reject(new Error('Chrome normal tidak merespons. Biarkan tab penghubung terbuka, periksa halaman sumber, lalu ulangi.')); }, this.timeout);
      this.jobs.set(id, { task: { id, type, url, source, limit: Math.min(20, Math.max(1, limit)) }, resolve, reject, timer, owner: null });
    });
  }
  poll(client, busy = false) {
    if (!/^[\w-]{8,80}$/.test(client || '')) throw new Error('ID penghubung tidak valid');
    this.lastSeen = Date.now();
    if (this.settings.mode !== 'chrome' || busy) return null;
    if ([...this.jobs.values()].some(j => j.owner)) return null;
    const job = [...this.jobs.values()].find(j => !j.owner);
    if (!job) return null;
    job.owner = client; return job.task;
  }
  complete(id, client, payload) {
    const job = this.jobs.get(id);
    if (!job || job.owner !== client) throw new Error('Tugas sudah selesai atau bukan milik penghubung ini');
    clearTimeout(job.timer); this.jobs.delete(id);
    try {
      if (payload.error) throw new Error(String(payload.error).slice(0, 600));
      const task = job.task, result = payload.result;
      if (task.type === 'discover') {
        if (!Array.isArray(result?.urls)) throw new Error('Hasil pencarian Chrome tidak valid');
        const urls = [...new Set(result.urls.filter(u => typeof u === 'string' && u.length < 4096 && isDetailURL(u, task.source)).map(canonicalURL))].slice(0, task.limit);
        if (!urls.length) throw new Error('Tidak ada tautan listing terbaca. Periksa pencarian di Chrome atau masukkan URL detail.');
        job.resolve(urls);
      } else {
        if (!result || sourceFor(result.url) !== task.source || canonicalURL(result.url) !== canonicalURL(task.url)) throw new Error('Halaman Chrome berpindah dari listing yang diminta');
        const s = result.snapshot || {}, clean = (v, max) => typeof v === 'string' ? v.slice(0, max) : '';
        const snapshot = { title: clean(s.title, 300), text: clean(s.text, 10000), address: clean(s.address, 800), images: (Array.isArray(s.images) ? s.images : []).filter(u => typeof u === 'string' && u.length < 4096 && /^https:\/\//.test(u)).slice(0, 30) };
        job.resolve({ html: '', snapshot });
      }
    } catch (e) { job.reject(e); }
  }
  cancel() { for (const j of this.jobs.values()) { clearTimeout(j.timer); j.reject(new Error('Pengambilan Chrome dihentikan')); } this.jobs.clear(); }
  disconnect(client) { for (const [id,j] of this.jobs) if(j.owner===client){clearTimeout(j.timer);j.reject(new Error('Penghubung Chrome diputuskan'));this.jobs.delete(id);}this.lastSeen=0; }
}
