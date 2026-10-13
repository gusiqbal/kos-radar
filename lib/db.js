import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { canonicalURL } from './config.js';
import { listingId } from './extract.js';
export function createStore(dir) {
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(path.join(dir, 'kos-radar.sqlite'));
  db.exec(`PRAGMA journal_mode=WAL; CREATE TABLE IF NOT EXISTS listings (id TEXT PRIMARY KEY, url TEXT UNIQUE, data TEXT NOT NULL, favorite INTEGER DEFAULT 0, note TEXT DEFAULT '', first_seen TEXT NOT NULL, updated TEXT NOT NULL); CREATE TABLE IF NOT EXISTS runs (id TEXT PRIMARY KEY, data TEXT NOT NULL);`);
  // Older Maps rows kept tracking queries in the URL; re-key them and merge rows that are the same place.
  db.exec('BEGIN');
  for (const r of db.prepare("SELECT * FROM listings WHERE url LIKE '%?%'").all()) {
    const url = canonicalURL(r.url), id = listingId(url), same = db.prepare('SELECT * FROM listings WHERE id = ?').get(id);
    if (same) {
      const note = [same.note, r.note].filter(Boolean).filter((n, i, a) => a.indexOf(n) === i).join('\n');
      db.prepare('UPDATE listings SET favorite = ?, note = ?, first_seen = min(first_seen, ?) WHERE id = ?').run(same.favorite || r.favorite ? 1 : 0, note, r.first_seen, id);
      db.prepare('DELETE FROM listings WHERE id = ?').run(r.id);
    } else db.prepare('UPDATE listings SET id = ?, url = ?, data = ? WHERE id = ?').run(id, url, JSON.stringify({ ...JSON.parse(r.data), id, url }), r.id);
  }
  db.exec('COMMIT');
  return {
    upsert(record) {
      const exists = !!db.prepare('SELECT id FROM listings WHERE id = ?').get(record.id);
      db.prepare(`INSERT INTO listings (id,url,data,first_seen,updated) VALUES (?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data,updated=excluded.updated`).run(record.id,record.url,JSON.stringify(record),record.fetchedAt,record.fetchedAt);
      return !exists;
    },
    listings() { return db.prepare('SELECT * FROM listings ORDER BY updated DESC').all().map(r => ({ ...JSON.parse(r.data), favorite: !!r.favorite, note: r.note, firstSeen: r.first_seen })); },
    patch(id, changes) {
      if ('favorite' in changes) db.prepare('UPDATE listings SET favorite=? WHERE id=?').run(changes.favorite ? 1 : 0, id);
      if ('note' in changes) db.prepare('UPDATE listings SET note=? WHERE id=?').run(String(changes.note).slice(0, 2000), id);
    },
    run(run) { db.prepare('INSERT OR REPLACE INTO runs VALUES (?,?)').run(run.id, JSON.stringify(run)); },
    runs() { return db.prepare('SELECT data FROM runs ORDER BY rowid DESC LIMIT 30').all().map(r => JSON.parse(r.data)); },
    close() { db.close(); }
  };
}
