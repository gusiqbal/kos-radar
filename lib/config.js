export const REGIONS = [
  { id: 'jaksel', name: 'Jakarta Selatan', search: 'Jakarta Selatan', terms: ['jakarta selatan', 'jaksel'], neighborhoods: [] },
  { id: 'jakbar', name: 'Jakarta Barat', search: 'Jakarta Barat', terms: ['jakarta barat', 'jakbar'], neighborhoods: [] },
  { id: 'jaktim', name: 'Jakarta Timur', search: 'Jakarta Timur', terms: ['jakarta timur', 'jaktim'], neighborhoods: [] },
  { id: 'tangsel', name: 'Tangerang Selatan', search: 'Ciputat Timur Pondok Aren Bintaro', terms: ['tangerang selatan', 'tangsel'], neighborhoods: ['ciputat', 'pondok aren', 'bintaro', 'rempoa', 'rengas', 'pondok ranji', 'jurang mangu'] },
  { id: 'depok', name: 'Depok', search: 'Cinere Beji Kukusan Depok', terms: ['depok'], neighborhoods: ['cinere', 'limo', 'beji', 'kukusan', 'pondok cina', 'pangkalan jati', 'gandul'] },
  { id: 'cibubur', name: 'Cibubur', search: 'Cibubur Ciracas', terms: ['cibubur'], neighborhoods: ['cibubur', 'ciracas', 'harjamukti'] },
  { id: 'bekasi', name: 'Bekasi', search: 'Pondok Gede Bekasi Barat Medan Satria', terms: ['bekasi'], neighborhoods: ['pondok gede', 'pondokgede', 'pondok melati', 'bekasi barat', 'medan satria', 'harapan indah', 'bintara', 'jatiwaringin', 'jatibening', 'jatiasih', 'kranji'] },
];

export const SOURCES = [
  { id: 'mamikos', name: 'Mamikos', domain: 'mamikos.com', mode: 'Halaman publik', home: 'https://mamikos.com/', hint: 'Data kamar terstruktur, harga bulanan, fasilitas, dan galeri foto.' },
  { id: 'olx', name: 'OLX', domain: 'olx.co.id', mode: 'Publik / browser', home: 'https://www.olx.co.id/', hint: 'Pencarian iklan indekos publik. Browser digunakan bila halaman memerlukan JavaScript.' },
  { id: 'facebook', name: 'Facebook Marketplace', domain: 'facebook.com', mode: 'Browser login', home: 'https://www.facebook.com/marketplace/', hint: 'Login di Chrome biasa dan hubungkan ekstensi lokal, lalu jalankan pencarian. Tidak melewati CAPTCHA atau blokir akses.' },
  { id: 'maps', name: 'Google Maps', domain: 'google.com', mode: 'Browser publik', home: 'https://www.google.com/maps/', hint: 'Mengambil halaman tempat dan foto. Harga, AC, dan KM dalam harus tertulis; jika belum jelas masuk Perlu dicek.' },
  { id: 'x', name: 'X / Twitter', domain: 'x.com', mode: 'Browser / API', home: 'https://x.com/', hint: 'Pencarian posting dengan foto melalui browser login, atau X_BEARER_TOKEN opsional di .env.' },
  { id: 'threads', name: 'Threads', domain: 'threads.com', mode: 'Browser / API', home: 'https://www.threads.com/', hint: 'Pencarian posting melalui browser, atau THREADS_ACCESS_TOKEN dengan izin pencarian di .env.' },
];

export function sourceFor(value) {
  try {
    const u = new URL(value);
    if (u.protocol !== 'https:' || u.username || u.password || (u.port && u.port !== '443')) return null;
    const h = u.hostname.replace(/^www\./, '');
    return SOURCES.find(s => h === s.domain || (s.id === 'x' && h === 'twitter.com') || (s.id === 'threads' && h === 'threads.net') || (s.id === 'facebook' && ['m.facebook.com', 'web.facebook.com'].includes(h)) || (s.id === 'maps' && ['maps.google.com', 'maps.app.goo.gl'].includes(h)))?.id || null;
  } catch { return null; }
}

export function canonicalURL(value) {
  const u = new URL(value);
  u.hash = '';
  u.search = '';
  return u.href.replace(/\/$/, '');
}

export function isDetailURL(value, source = sourceFor(value)) {
  if (!source || sourceFor(value) !== source) return false;
  const p = new URL(value).pathname;
  return ({ mamikos: /^\/room\//, olx: /\/item\//, facebook: /\/marketplace\/item\//, maps: /^\/maps\/place\//, x: /\/status\/\d+/, threads: /\/@[^/]+\/post\// })[source]?.test(p) || false;
}

export function sourceSearchURL(source, area) {
  const q = encodeURIComponent(`kost ${area}`);
  const mamikosArea = ({ 'Tangerang Selatan': 'ciputat-timur-tangerang-selatan', Depok: 'margonda-city-depok', Cibubur: 'cibubur-jakarta-timur', Bekasi: 'bekasi-barat-jawa-barat' })[area] || area.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  return ({
    mamikos: `https://mamikos.com/kost/kost-${mamikosArea}-murah`,
    olx: `https://www.olx.co.id/indekos_c4833/q-${encodeURIComponent(`kost ${area}`)}`,
    facebook: `https://www.facebook.com/marketplace/jakarta/search/?query=${q}`,
    maps: `https://www.google.com/maps/search/${q}/`,
    x: `https://x.com/search?q=${q}&src=typed_query&f=live`,
    threads: `https://www.threads.com/search?q=${q}&serp_type=default`,
  })[source];
}
