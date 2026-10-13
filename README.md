# Kos Radar

Aplikasi lokal untuk mengumpulkan listing kos dan melihat foto, harga, lokasi, sumber, serta catatan pribadi. Dibuat untuk pencarian Jakarta Selatan, Jakarta Barat, Jakarta Timur, Tangerang Selatan, Depok, Cibubur, dan Bekasi dekat Jakarta.

## Jalankan

Perlu Node.js 24+ dan Google Chrome. Dependensi telah dipasang pada laptop ini.

```sh
cd /Users/bagusmuhammad/bagusfolder/kos-radar
npm start
```

Buka **http://127.0.0.1:4317**. Alternatif: jalankan `start.command`. Jika memindahkan proyek ke laptop lain, jalankan `npm ci` dulu. `Ctrl+C` menghentikan server. Server hanya mendengarkan di `127.0.0.1`, tidak dibuka ke jaringan umum.

Untuk menjalankan salinan dari repository GitHub (akun harus memiliki akses):

```sh
git clone https://github.com/gusiqbal/kos-radar.git
cd kos-radar
npm ci
npm start
```

Database hasil pencarian, sesi login, konfigurasi `.env`, dan kode koneksi ekstensi tidak disertakan di repository. Pada salinan baru, data lokal dan kode koneksi dibuat saat server dijalankan. Pilih folder `chrome-extension` di dalam lokasi clone saat memasang ekstensi.

## Pemakaian

1. Klik **Cari kos baru**, pilih sumber, area, dan batas listing per sumber per area.
2. Untuk sumber selain Mamikos, hubungkan **Chrome normal** melalui ekstensi di bawah. Login memakai profil Chrome sehari-hari, lalu kembali ke dashboard dan mulai pencarian.
3. Tautan yang sudah ditemukan sendiri dapat dimasukkan melalui **Dari link listing**, satu URL detail per baris. Ini juga berguna jika pencarian sumber gagal.
4. Klik foto untuk melihat galeri, tautan asli, Maps, bukti fasilitas, tanggal pengambilan, dan catatan. Ikon hati menyimpan favorit. Ikon unduh mengekspor hasil sesuai kriteria sebagai JSON.
5. Periksa **Riwayat pencarian** untuk hasil, penolakan, dan kendala akses. **Hentikan** berhenti setelah operasi halaman yang sedang diproses selesai.

## Chrome normal — pemasangan sekali

1. Di Chrome yang biasa digunakan untuk login, buka `chrome://extensions` dan aktifkan **Developer mode**.
2. Klik **Load unpacked**, lalu pilih folder `/Users/bagusmuhammad/bagusfolder/kos-radar/chrome-extension`. Alternatif: unduh ZIP dari **Sumber data**, ekstrak, lalu pilih folder `chrome-extension` hasil ekstrak.
3. Klik ikon **Kos Radar — Chrome Connector** di menu Extensions Chrome. Tab penghubung akan terbuka.
4. Di dashboard **Sumber data**, pilih **Chrome normal**, klik **Salin kode koneksi**, tempel di tab penghubung, lalu klik **Hubungkan Chrome ini**. Setujui permintaan akses situs sumber. Alamat mesin bawaan adalah `http://127.0.0.1:4317`.
5. Login ke sumber di tab Chrome biasa jika diperlukan. Biarkan tab penghubung terbuka selama pencarian. Pastikan dashboard menampilkan **Chrome terhubung**, kemudian mulai pencarian atau impor URL listing.

Chrome memakai sesi login profil tempat ekstensi dipasang. Ekstensi membuka tab kerja sendiri untuk pencarian/detail dan menutupnya setelah selesai; tab yang memerlukan login atau pemeriksaan manusia dibiarkan terbuka. Mesin Node lokal tetap mengerjakan parsing, filter, verifikasi gambar, penyimpanan, dan dashboard. Ekstensi mengirim judul, deskripsi listing, lokasi dan URL foto; tidak menyalin cookie, kata sandi, HTML penuh, tab lain, atau percakapan pribadi. Ekstensi tidak memakai remote debugging atau profil Playwright.

Kode koneksi tersimpan lokal dan diperlukan untuk menghubungi antrean mesin. **Cabut koneksi ekstensi** mengganti kode tersebut; ekstensi harus dihubungkan ulang. Jika tab penghubung ditutup atau laptop tidur, buka kembali dan tekan **Hubungkan Chrome ini**. Jika port server diubah, sesuaikan alamat di penghubung. Hanya alamat HTTP `127.0.0.1` yang diterima.

Mamikos tetap menggunakan jalur publik yang sudah berjalan, tanpa ekstensi. Mode **Browser terpisah (Playwright)** tetap tersedia sebagai cadangan dan menggunakan profil terpisah `data/browser`; sesi login Chrome utama tidak disalin ke profil tersebut.

## Filter

Saat ini tidak ada filter bawaan: semua listing yang ditemukan disimpan dan tampil di **Jelajahi kos**, termasuk yang tidak memenuhi syarat di bawah (alasannya tertulis di kartu). Harga, fasilitas, jenis penghuni, wilayah, dan sumber dipilih sendiri di panel filter. Filter wilayah memakai area di alamat listing, atau wilayah yang dicari bila alamat tidak menyebutnya. Aturan di bawah tetap dipakai untuk label status (sesuai / perlu dicek / tidak sesuai).

- Harga bulanan yang jelas, maksimal **Rp2.500.000**; harga harian/mingguan tidak dianggap bulanan.
- AC, kamar mandi dalam, putra/campur harus disebutkan dalam data tipe kamar atau uraian listing.
- Wajib ada foto listing yang dapat diunduh sebagai gambar valid ketika pengambilan. Foto ikon, avatar, dan logo diabaikan. Maksimal 6 foto yang sudah diperiksa disimpan sebagai URL; tidak ada foto ilustrasi/demo.
- Listing yang jelas gagal syarat ditolak. Listing bergambar dengan data belum jelas masuk **Perlu dicek**, terpisah dari hasil utama. Harga varian yang ambigu tidak dipilih otomatis berdasarkan nominal termurah.
- Mamikos memakai data tipe kamar terstruktur, bukan fasilitas kamar rekomendasi atau tarif promosi bulan pertama. Kamar yang tercatat habis ditolak.
- Perbatasan dipilih berdasarkan nama area, **bukan jarak atau waktu tempuh**. Daftar ada di `lib/config.js`. Bekasi bukan berarti seluruh kabupaten; Cikarang, Tambun, Cibitung, Cileungsi, dan area jauh lain tidak diloloskan. Area yang belum jelas memerlukan pemeriksaan.
- Maps memakai koordinat/tautan sumber bila tersedia; jika tidak tersedia, tautan diberi label **Cari di Maps**. Koordinat sumber dapat disamarkan.

## Konektor dan batas nyata

| Sumber | Cara mengambil | Kebutuhan / batas |
| --- | --- | --- |
| Mamikos | Browser menemukan kartu kos; HTTP membaca JSON detail publik | Penemuan otomatis dan impor detail sudah diuji pada listing nyata. Selector kartu menyesuaikan UI saat pengembangan. |
| OLX | Ekstensi Chrome membaca pencarian/detail listing | Akses jaringan dapat gagal atau dibatasi. Ketiadaan periode harga/jenis penghuni masuk Perlu dicek. |
| Facebook Marketplace | Ekstensi membuka pencarian dan halaman detail di Chrome biasa | Login sendiri biasanya diperlukan. Baca metadata/perincian dialog listing; tidak membaca pesan pribadi. |
| Google Maps | Ekstensi mencari tempat dan membaca halaman tempat/foto | Maps sering tidak mencantumkan tarif kos dan fasilitas; hasil tersebut masuk Perlu dicek. Ulasan pengguna tidak dianggap bukti fasilitas dari pemilik. |
| X | Ekstensi Chrome pada pencarian/permalink atau API resmi | Login atau token API opsional. API memakai recent search dan lampiran gambar. |
| Threads | Ekstensi Chrome pada pencarian/permalink atau API resmi | Login atau token dengan izin pencarian publik. API menyertakan gambar carousel. |

Konektor browser sosial disediakan tetapi **belum terverifikasi dengan akun pengguna yang login**. Tidak ada jaminan setiap platform dapat diambil pada setiap saat: login, CAPTCHA, rate limit, perubahan markup, dan kebijakan akses sumber dapat membatasi hasil. Aplikasi mencatat kendala; tidak melewati CAPTCHA, blokir akses, atau paywall. Tidak pernah mengirim pesan ke pemilik kos. Ketersediaan dan biaya tambahan tetap dikonfirmasi manual.

Pencarian bukan crawl seluruh internet: per wilayah membaca hasil yang dimuat (Mamikos sampai 20 kartu, sumber lain sampai 3 scroll), kemudian mengolah maksimal batas pilihan. Penolakan, duplikat URL, atau hasil kosong bisa membuat jumlah tersimpan lebih kecil dari batas. Daftar favorit/catatan bertahan ketika URL yang sama diperbarui; deduplikasi lintas sumber belum otomatis.

## API opsional

Salin `.env.example` menjadi `.env`, isi hanya jika diperlukan, lalu restart. Jangan menaruh token di frontend atau membagikan `.env`.

- `BRAVE_SEARCH_API_KEY`: penemuan listing web terindeks sebagai alternatif penelusuran publik. Tanpa token, aplikasi memakai halaman sumber terlebih dahulu; DuckDuckGo HTML sebagai fallback bisa gagal di jaringan tertentu.
- `X_BEARER_TOKEN`: [X recent search](https://docs.x.com/x-api/posts/search-recent-posts), termasuk `attachments.media_keys` dan field foto.
- `THREADS_ACCESS_TOKEN`: [pencarian Threads resmi Meta](https://www.postman.com/meta/threads/request/m9j4i2x/search-for-threads-posts); izin `threads_keyword_search` untuk konten publik.
- `BROWSER_CHANNEL=chrome` secara default untuk Mamikos publik dan mode cadangan Playwright; bisa memakai `chromium` jika browser Playwright sudah dipasang. Tidak mengubah browser ekstensi.
- `PORT=4317` dan `KOS_DATA_DIR` dapat disesuaikan.

## Data dan struktur

- `data/kos-radar.sqlite`: listing, favorit, catatan, riwayat. SQLite WAL lokal.
- `data/browser/`: profil login Chrome khusus aplikasi. Folder ini dapat berisi sesi akun; jangan unggah atau commit.
- `data/chrome-bridge.json`: mode browser dan kode koneksi rahasia lokal; jangan dibagikan.
- `.gitignore` mengecualikan data runtime dan `.env`.
- `server.js`: API Express dan dashboard.
- `lib/config.js`: wilayah, sumber, dan allowlist URL.
- `lib/extract.js`: ekstraksi dan penyaringan deterministik dengan bukti sumber.
- `lib/browser.js`: penemuan/ekstraksi melalui browser, login manual.
- `lib/chrome-bridge.js` dan `lib/source-browser.js`: antrean ekstensi, pairing, validasi hasil, dan pemilihan browser.
- `chrome-extension/`: ekstensi Chrome Manifest V3, tanpa dependensi atau proses build. `chrome-connector.zip` berisi salinan siap diekstrak.
- `lib/scraper.js`: antrean tunggal, konektor, progres, dan penghentian.
- `lib/network.js`: fetch dibatasi ukuran/waktu, validasi foto dan URL publik.
- `public/`: dashboard tanpa build, responsif, bahasa Indonesia.

Antarmuka memakai palet hijau/sage dan keluarga font yang sudah digunakan. Gaya komponen mengadaptasi HTML referensi `2026-10-05_CLIENT_WEB_IAM_redesign.html`: sidebar mengambang, kartu putih dengan bayangan lembut, radius 20–24 px, kontrol berbentuk pil, serta latar ambient. Aturan permukaan komponen ada di `public/components.css`; gaya dasar dan font ada di `public/style.css`. Galeri menampilkan foto listing sebenarnya.

Proyek tidak memasang jadwal pencarian otomatis atau layanan startup sistem.

## Pengujian

Pengambilan langsung pada **7 Oktober 2026** menghasilkan **28 kos sesuai kriteria** (Rp1.000.000–Rp2.500.000/bulan) dan **6 listing perlu dicek**. Seluruh 34 listing tersimpan memiliki foto yang lolos pemeriksaan. Hasil utama berasal dari Mamikos: Jakarta Barat 7, Jakarta Selatan 4, Jakarta Timur 10, Tangerang Selatan 4, Depok 2, Bekasi 1. Hasil sekitar Cibubur dapat tercatat sebagai Jakarta Timur sesuai alamat sumber.

Uji sumber lain: Google Maps berhasil menghasilkan 1 listing bergambar yang datanya belum lengkap; Facebook Marketplace berhasil membaca 1 listing dan menolaknya karena khusus perempuan. OLX mengalami kegagalan akses, X tidak selesai memuat, dan Threads tidak menampilkan tautan listing pada sesi tanpa login. Ketiganya belum terbukti menghasilkan data pada laptop ini. Rincian percobaan tersimpan dalam **Riwayat pencarian**. Angka di atas adalah hasil saat pengujian, bukan jaminan kamar masih tersedia.

```sh
npm run check
```

41 pengujian otomatis lulus pada 13 Oktober 2026. Cakupannya meliputi nominal Rupiah, tarif harian vs bulanan, harga normal vs promo bulan pertama, varian ambigu, negasi fasilitas, tipe penghuni, batas area, parsing tanpa menjalankan skrip sumber, kontaminasi listing rekomendasi, validasi URL, deduplikasi, persistensi favorit/catatan, penanganan sumber yang gagal, dan pembatalan. Pengujian konektor mencakup pairing/pencabutan, kepemilikan tugas, timeout, penyaringan URL/data, pemilihan browser, pembersihan tab kerja, serta autentikasi dan pembatasan origin pada API lokal. Pengujian unit memakai fixture kecil; data dashboard berasal dari pengambilan listing publik yang sebenarnya. Galeri, filter, dan penyimpanan favorit sebelumnya juga diperiksa melalui dashboard.

Ekstensi Chrome normal belum diuji langsung dengan akun pengguna yang login. Hasil pengambilan tanggal 7 Oktober di atas berasal dari mesin sebelumnya, bukan bukti pengambilan melalui ekstensi baru.
