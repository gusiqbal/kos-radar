import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { SOURCES } from './config.js';

export class SourceBrowser {
  constructor(automated, bridge) { this.automated = automated; this.bridge = bridge; }
  usesChrome(source) { return this.bridge.settings.mode === 'chrome' && source !== 'mamikos'; }
  get context() { return this.automated.context; }
  async login(source) {
    const url = SOURCES.find(s => s.id === source)?.home;
    if (!url) throw new Error('Sumber tidak dikenal');
    if (this.bridge.settings.mode !== 'chrome') return this.automated.login(source);
    if (process.platform === 'darwin') await promisify(execFile)('/usr/bin/open', ['-a', 'Google Chrome', url]);
    else throw new Error('Buka Chrome biasa dan kunjungi ' + url);
  }
  discover(url, source, limit) { return this.usesChrome(source) ? this.bridge.request('discover', url, source, limit) : this.automated.discover(url, source, limit); }
  extract(url, source) { return this.usesChrome(source) ? this.bridge.request('extract', url, source) : this.automated.extract(url, source); }
  async close() { this.bridge.cancel(); await this.automated.close(); }
}
