import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createStore } from './lib/db.js';
import { Browser } from './lib/browser.js';
import { ChromeBridge } from './lib/chrome-bridge.js';
import { SourceBrowser } from './lib/source-browser.js';
import { Scraper } from './lib/scraper.js';
import { SOURCES, REGIONS, isDetailURL, sourceFor } from './lib/config.js';
import { expandShortURL } from './lib/network.js';

const root=path.dirname(fileURLToPath(import.meta.url));
const dataDir=process.env.KOS_DATA_DIR || path.join(root,'data');
const store=createStore(dataDir), bridge=new ChromeBridge(dataDir), browser=new SourceBrowser(new Browser(dataDir), bridge), scraper=new Scraper(store,browser);
for (const run of store.runs()) if (run.status === 'running') {run.status='interrupted';run.finishedAt=new Date().toISOString();store.run(run);}
const app=express();
const port=Number(process.env.PORT || 4317);
app.disable('x-powered-by');
app.use((req,res,next)=>{
  const allowed=[`127.0.0.1:${port}`,`localhost:${port}`];
  if(!allowed.includes(req.headers.host)) return res.status(403).json({error:'Akses hanya untuk localhost'});
  if (/^\/api\/chrome\/(poll|result|stop)$/.test(req.path)) {
    const origin=req.headers.origin || '';
    if (!/^chrome-extension:\/\/[a-p]{32}$/.test(origin)) return res.status(403).json({error:'Hanya ekstensi Chrome'});
    res.setHeader('Access-Control-Allow-Origin',origin);res.setHeader('Vary','Origin');
    res.setHeader('Access-Control-Allow-Headers','Content-Type, Authorization');res.setHeader('Access-Control-Allow-Methods','POST, OPTIONS');
    res.setHeader('Cache-Control','no-store');
    if(req.method==='OPTIONS')return res.sendStatus(204);
    if(req.method!=='POST' || !bridge.authorized(req.headers.authorization?.replace(/^Bearer /,'')))return res.status(403).json({error:'Kode koneksi tidak valid. Salin kembali dari dashboard.'});
    return next();
  }
  if(req.headers.origin && !allowed.some(h=>req.headers.origin===`http://${h}`)) return res.status(403).json({error:'Origin tidak diizinkan'});
  if(!['GET','HEAD'].includes(req.method) && req.headers['x-kos-radar']!=='1') return res.status(403).json({error:'Header aplikasi diperlukan'});
  res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','no-referrer');
  res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' https: data:; connect-src 'self'; font-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
  next();
});
app.use(express.json({limit:'256kb'}));
app.post('/api/chrome/poll',(req,res)=>res.json({task:bridge.poll(req.body?.client,!!req.body?.busy),mode:bridge.settings.mode}));
app.post('/api/chrome/result',(req,res)=>{bridge.complete(req.body?.id,req.body?.client,req.body || {});res.json({ok:true});});
app.post('/api/chrome/stop',(req,res)=>{bridge.disconnect(req.body?.client);res.json({ok:true});});
app.get('/api/browser/extension.zip',(req,res)=>res.download(path.join(root,'chrome-connector.zip')));
app.get('/api/state',(req,res)=>res.json({listings:store.listings(),runs:store.runs(),active:scraper.active,sources:SOURCES.map(s=>({...s,apiConfigured:s.id==='x'?!!process.env.X_BEARER_TOKEN:s.id==='threads'?!!process.env.THREADS_ACCESS_TOKEN:false})),regions:REGIONS,browserOpen:!!browser.context,chrome:bridge.status()}));
app.post('/api/browser/mode',(req,res)=>{
  if(scraper.active?.status==='running')return res.status(409).json({error:'Hentikan pencarian sebelum mengganti mode browser.'});
  bridge.setMode(req.body?.mode);res.json(bridge.status());
});
app.post('/api/browser/pairing',(req,res)=>{res.setHeader('Cache-Control','no-store');res.json({token:bridge.settings.token});});
app.post('/api/browser/disconnect',(req,res)=>{scraper.cancelled=true;bridge.rotate();res.json(bridge.status());});
app.post('/api/runs',async(req,res)=>{
  const body=req.body || {};
  const sources=Array.isArray(body.sources)?body.sources:['mamikos','olx'];
  const regions=Array.isArray(body.regions)?body.regions:REGIONS.map(r=>r.id);
  const raw=Array.isArray(body.urls)?[...new Set(body.urls.map(x=>String(x).trim()).filter(Boolean))]:[];
  if(raw.length>30) return res.status(400).json({error:'Maksimal 30 URL detail dari Mamikos, OLX, Marketplace, Maps, X, atau Threads.'});
  const urls=[...new Set(await Promise.all(raw.map(u=>expandShortURL(u).catch(()=>u))))];
  if(urls.length>30 || urls.some(u=>!isDetailURL(u))) return res.status(400).json({error:'Maksimal 30 URL detail dari Mamikos, OLX, Marketplace, Maps, X, atau Threads.'});
  if(!sources.length || sources.some(s=>!SOURCES.some(x=>x.id===s)) || !regions.length || regions.some(r=>!REGIONS.some(x=>x.id===r))) return res.status(400).json({error:'Pilih sumber dan wilayah yang valid.'});
  const limit=Number(body.limit || 6);
  if(!Number.isInteger(limit) || limit<1 || limit>20) return res.status(400).json({error:'Batas listing harus 1–20 per sumber per wilayah.'});
  const needsChrome = bridge.settings.mode==='chrome' && (urls.length ? urls.some(u=>sourceFor(u)!=='mamikos') : sources.some(s=>s!=='mamikos' && !(s==='x'&&process.env.X_BEARER_TOKEN) && !(s==='threads'&&process.env.THREADS_ACCESS_TOKEN)));
  if(needsChrome && !bridge.status().connected)return res.status(409).json({error:'Chrome normal belum terhubung. Buka Sumber data untuk memasang dan menghubungkan ekstensi.'});
  try { res.status(202).json(scraper.start({sources,regions,urls,limit})); } catch(e) {res.status(409).json({error:e.message});}
});
app.post('/api/runs/cancel',(req,res)=>{scraper.cancelled=true;bridge.cancel();res.json({ok:true});});
app.patch('/api/listings/:id',(req,res)=>{
  if(!store.listings().some(r=>r.id===req.params.id))return res.status(404).json({error:'Listing tidak ditemukan'});
  store.patch(req.params.id,req.body || {});res.json({ok:true});
});
app.post('/api/browser/:source',async(req,res)=>{
  if(scraper.active?.status==='running')return res.status(409).json({error:'Hentikan pencarian sebelum membuka browser login.'});
  try{await browser.login(req.params.source);res.json({ok:true});}catch(e){res.status(400).json({error:e.message});}
});
app.get('/api/export',(req,res)=>{
  res.setHeader('Content-Disposition','attachment; filename="kos-radar.json"');res.json({exportedAt:new Date().toISOString(),listings:store.listings()});
});
app.use(express.static(path.join(root,'public')));
app.use((err,req,res,next)=>{res.status(400).json({error:err instanceof SyntaxError?'Format JSON tidak valid':err.message});});
const server=app.listen(port,'127.0.0.1',()=>console.log(`Kos Radar siap: http://127.0.0.1:${port}`));
async function shutdown(){scraper.cancelled=true;await browser.close();server.close();store.close();process.exit(0);}
process.on('SIGINT',shutdown);process.on('SIGTERM',shutdown);
