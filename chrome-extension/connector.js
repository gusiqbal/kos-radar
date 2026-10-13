import {localEndpoint} from './policy.js';
import {runTask} from './runner.js';
const $=s=>document.querySelector(s),client=crypto.randomUUID();
let connected=false,busy=false,endpoint='',token='',release,timer,session=0;
const saved=await chrome.storage.local.get(['endpoint','token']);
$('#endpoint').value=saved.endpoint||'http://127.0.0.1:4317';$('#token').value=saved.token||'';
const status=s=>$('#status').textContent=s;
function log(s){const li=document.createElement('li');li.textContent=new Date().toLocaleTimeString('id-ID')+' · '+s;$('#events').prepend(li);while($('#events').children.length>20)$('#events').lastChild.remove();}
async function request(route,body){
  const res=await fetch(endpoint+'/api/chrome/'+route,{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify(body),signal:AbortSignal.timeout(8000)});
  const data=await res.json();if(!res.ok)throw new Error(data.error||'Mesin lokal belum dapat diakses');return data;
}
function stop(){if(connected)request('stop',{client}).catch(()=>{});connected=false;session++;clearTimeout(timer);release?.();release=null;$('#start').disabled=busy;$('#stop').disabled=true;$('#token').disabled=false;$('#endpoint').disabled=false;status('Terputus. Tab sumber milik Anda tetap terbuka.');}
$('#stop').onclick=stop;
$('#connect').onsubmit=async e=>{
  e.preventDefault();
  if(connected||busy)return;
  try{
    endpoint=localEndpoint($('#endpoint').value.trim());token=$('#token').value.trim();
    if(!/^[a-f0-9]{64}$/.test(token))throw new Error('Salin kode koneksi dari Sumber data di dashboard.');
    const requested=chrome.runtime.getManifest().optional_host_permissions;
    if(!await chrome.permissions.request({origins:requested}))throw new Error('Akses sumber belum diizinkan.');
    await navigator.locks.request('kos-radar-connector',{ifAvailable:true},async lock=>{
      if(!lock)throw new Error('Penghubung sudah aktif di tab ekstensi lain.');
      await chrome.storage.local.set({endpoint,token});
      connected=true;session++;$('#start').disabled=true;$('#stop').disabled=false;$('#token').disabled=true;$('#endpoint').disabled=true;
      log('Penghubung diaktifkan.');
      const held=new Promise(r=>release=r);poll();await held;
    });
  }catch(e){stop();status(e.message);}
};
async function poll(){
  if(!connected)return;
  const current=session;
  try{
    // Polling also sends heartbeats while one tab task runs.
    const data=await request('poll',{client,busy});
    if(!connected||current!==session)return;
    if(!busy)status(data.mode==='chrome'?'Terhubung. Mulai pencarian dari dashboard Kos Radar.':'Terhubung. Pilih mode Chrome normal di dashboard.');
    if(data.task&&!busy){
      busy=true;const task=data.task;status('Mengambil '+task.source+'…');log(task.type+' · '+task.source);
      (async()=>{
        let payload;
        try{payload={result:await runTask(task,chrome,()=>connected&&current===session)};}catch(e){payload={error:e.message};log(e.message);}
        try{if(connected&&current===session)await request('result',{id:task.id,client,...payload});}catch(e){log('Hasil tidak diterima: '+e.message);}
        finally{busy=false;$('#start').disabled=connected;}
      })();
    }
  }catch(e){if(current!==session)return;status(e.message);if(/Kode koneksi/.test(e.message)){stop();status(e.message);}}
  if(connected&&current===session)timer=setTimeout(poll,2000);
}
window.addEventListener('beforeunload',()=>{connected=false;});
