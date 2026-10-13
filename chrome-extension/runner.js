import {validTask,sourceForURL,isDetail} from './policy.js';
import {capturePage,scrollSearch} from './capture.js';
const delay=ms=>new Promise(r=>setTimeout(r,ms));
export async function runTask(task, api=chrome, running=()=>true) {
  if(!validTask(task))throw new Error('Tugas bukan halaman sumber kos yang diizinkan');
  const tab=await api.tabs.create({url:task.url,active:false});
  let keep=false;
  try {
    const deadline=Date.now()+40000;
    let loaded=false;
    while(Date.now()<deadline){
      if(!running())throw new Error('Penghubung dihentikan');
      const live=await api.tabs.get(tab.id);
      if(live.status==='complete'){loaded=true;break;}
      await delay(400);
    }
    if(!loaded)throw new Error('Sumber tidak selesai memuat dalam batas waktu. Buka sumber di Chrome lalu ulangi.');
    await delay(2000);
    const read=async(type)=>{
      if(!running())throw new Error('Penghubung dihentikan');
      const live=await api.tabs.get(tab.id);
      if(sourceForURL(live.url)!==task.source)throw new Error('Login diperlukan atau sumber berpindah domain. Buka sumber dan login di Chrome biasa.');
      const [result]=await api.scripting.executeScript({target:{tabId:tab.id},func:capturePage,args:[task.source,type]});
      if(!result?.result)throw new Error('Halaman belum dapat dibaca');
      return result.result;
    };
    if(task.type==='extract')return await read('extract');
    const urls=new Set();
    for(let i=0;i<3;i++){
      const result=await read('discover');
      result.urls.filter(u=>isDetail(u,task.source)).forEach(u=>urls.add(u));
      if(urls.size>=task.limit)break;
      await api.scripting.executeScript({target:{tabId:tab.id},func:scrollSearch});
      await delay(1300);
    }
    return {urls:[...urls].slice(0,task.limit)};
  }catch(e){keep=/Login diperlukan|pemeriksaan manusia/.test(e.message);throw e;}
  finally{if(!keep)await api.tabs.remove(tab.id).catch(()=>{});}
}
