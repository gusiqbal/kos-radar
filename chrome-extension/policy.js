export function sourceForURL(value) {
  try {
    const u=new URL(value),h=u.hostname.replace(/^www\./,'');
    if(u.protocol!=='https:'||u.username||u.password||(u.port&&u.port!=='443'))return null;
    return ({'olx.co.id':'olx','facebook.com':'facebook','m.facebook.com':'facebook','web.facebook.com':'facebook','google.com':'maps','maps.google.com':'maps','x.com':'x','twitter.com':'x','threads.com':'threads','threads.net':'threads'})[h]||null;
  }catch{return null;}
}
export function isDetail(value,source) {
  if(sourceForURL(value)!==source)return false;
  return ({olx:/\/item\//,facebook:/\/marketplace\/item\//,maps:/^\/maps\/place\//,x:/\/status\/\d+/,threads:/\/@[^/]+\/post\//})[source]?.test(new URL(value).pathname)||false;
}
export function validTask(task) {
  if(!task||sourceForURL(task.url)!==task.source)return false;
  if(task.type==='extract')return isDetail(task.url,task.source);
  if(task.type!=='discover')return false;
  return ({olx:/^\/indekos_/,facebook:/^\/marketplace\/[^/]+\/search\//,maps:/^\/maps\/search\//,x:/^\/search$/,threads:/^\/search$/})[task.source]?.test(new URL(task.url).pathname)||false;
}
export function localEndpoint(value) {
  const u=new URL(value);
  if(u.protocol!=='http:'||u.hostname!=='127.0.0.1'||u.username||u.password||u.pathname!=='/'||u.search||u.hash)throw new Error('Alamat mesin harus http://127.0.0.1:PORT');
  return u.origin;
}
