// This function runs in an isolated world. Only public listing fields are returned.
export function capturePage(source, type) {
  const body=(document.body?.innerText||'').slice(0,12000);
  if(/\/(?:login|i\/flow\/login|checkpoint)(?:\/|$)/.test(location.pathname))throw new Error('Login diperlukan. Login di tab Chrome biasa, lalu ulangi pencarian.');
  if(/verify (?:you are|you're) human|unusual traffic|automated queries|security check|captcha|konfirmasi bahwa Anda/i.test(body)||document.querySelector('iframe[src*="captcha"],input[name="captcha"]'))throw new Error('Sumber meminta pemeriksaan manusia. Selesaikan sendiri di Chrome, lalu ulangi.');
  if(type==='discover')return {url:location.href,urls:[...document.querySelectorAll('a[href]')].map(a=>a.href).slice(0,2000)};
  const meta=n=>document.querySelector(`meta[property="og:${n}"]`)?.content||'';
  let scope=document.querySelector('main,[role="main"]')||document.body;
  if(source==='x') {
    const post=location.pathname.match(/\/status\/(\d+)/)?.[1];
    scope=[...document.querySelectorAll('article[data-testid="tweet"]')].find(a=>[...a.querySelectorAll('a[href]')].some(l=>l.href.includes('/status/'+post)))||null;
  }
  if(source==='facebook') {
    // The Messenger panel is also a dialog with an h1; never read a container that holds chat threads.
    const chat=el=>el.querySelector('a[href*="/messages/"]')||/^(obrolan|chats|messenger)$/i.test(el.querySelector('h1').innerText.trim());
    scope=[...document.querySelectorAll('[role="dialog"],[role="main"]')].find(d=>d.querySelector('h1')&&!chat(d))||null;
  }
  let title=scope?.querySelector('h1')?.innerText||meta('title'),text=meta('description'),address='';
  let imageScope=null;
  if(source==='x') {text=scope?.querySelector('[data-testid="tweetText"]')?.innerText||text;imageScope=scope?.querySelector('[data-testid="tweetPhoto"]');}
  if(source==='facebook'&&scope){text=scope.innerText.split(/Informasi penjual|Seller information|Pilihan hari ini|Today's picks|Iklan serupa|Similar listings/)[0];imageScope=scope;}
  if(source==='olx') {text=[document.querySelector('[data-aut-id="itemPrice"]')?.innerText,document.querySelector('[data-aut-id="itemDescriptionContent"]')?.innerText].filter(Boolean).join('\n')||text;address=document.querySelector('[data-aut-id="itemLocation"]')?.innerText||'';imageScope=document.querySelector('[data-aut-id="itemComponent"]');}
  if(source==='maps'){text=scope?.innerText.split(/Ulasan|Reviews/)[0]||text;address=document.querySelector('[data-item-id="address"]')?.innerText||'';imageScope=scope;}
  const images=imageScope?[...imageScope.querySelectorAll('img')].filter(i=>i.naturalWidth>=300&&i.naturalHeight>=180&&!/profile|avatar/i.test(i.alt)).map(i=>i.currentSrc||i.src):[];
  if(meta('image'))images.push(meta('image'));
  // Do not serialize full HTML, inline app state, inputs, account menus, or comments.
  return {url:location.href,snapshot:{title:title.slice(0,300),text:text.slice(0,10000),address:address.slice(0,800),images:[...new Set(images)].filter(u=>u.startsWith('https:')).slice(0,30)}};
}
export function scrollSearch(){const feed=document.querySelector('[role="feed"]');if(feed)feed.scrollBy(0,1200);else window.scrollBy(0,1200);}
