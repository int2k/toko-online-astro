# Toko Online Gratis (toko-online-astro)

Repo pendamping seri tutorial di [duakilo.net](https://duakilo.net): membangun toko online dengan biaya Rp0 memakai **Astro + Cloudflare + Supabase**. Seluruh pengerjaannya dibantu agent AI gratis.

Setiap langkah tutorial punya branch sendiri. Kamu bisa langsung melompat ke langkah mana pun, atau membandingkan perubahan antar langkah.

## Daftar langkah

| Branch | Isi | Status |
|---|---|---|
| `step-00-start` | Proyek Astro kosong, siap deploy ke Cloudflare | ✅ |
| `step-01-katalog` | Halaman katalog produk dari Supabase | ✅ |
| `step-02-detail-produk` | Halaman detail produk | ✅ |
| `step-03-keranjang` | Keranjang belanja | ✅ |
| `step-04-checkout-wa` | Checkout lewat WhatsApp | ✅ |
| `step-05-admin` | Halaman admin untuk kelola produk | ✅ |
| `step-06-anti-pause` | Menjaga proyek Supabase gratis agar tidak di-pause | ✅ |
| `step-07-midtrans` | Pembayaran dengan Midtrans | ✅ |

`main` selalu berisi hasil akhir langkah terbaru.

## Cara memakai per langkah

Clone langsung pada langkah tertentu:

```bash
git clone -b step-00-start https://github.com/int2k/toko-online-astro.git
cd toko-online-astro
npm install
npm run dev
```

Lihat perubahan dari satu langkah ke langkah berikutnya di GitHub:

```
https://github.com/int2k/toko-online-astro/compare/step-00-start...step-01-katalog
```

Atau pindah langkah di repo yang sudah di-clone:

```bash
git fetch origin
git switch step-01-katalog
```

## Konfigurasi Supabase

Mulai dipakai di `step-01-katalog`. Salin contoh lalu isi nilainya dari dialog Connect atau Settings → API Keys di Supabase Dashboard:

```bash
cp .env.example .env
```

File `.env` sudah masuk `.gitignore`, jadi jangan di-commit.

## Deploy ke Cloudflare

Situs di-deploy sebagai **Cloudflare Workers dengan static assets** (konfigurasi di `wrangler.jsonc`), bukan Cloudflare Pages. Cloudflare sekarang mengarahkan proyek baru ke Workers, dan langkah-langkah berikutnya (checkout, admin) butuh kode server yang bisa ditambahkan di Worker yang sama.

```bash
npx wrangler login   # sekali saja
npm run deploy       # build lalu deploy
```

Situs akan tersedia di `https://toko-online-astro.<akun-kamu>.workers.dev`.

## Admin (step-05)

Halaman admin ada di `/admin/login`. Alamatnya bisa diganti lewat `PUBLIC_ADMIN_PATH` di `.env` (mis. `kelola-toko` → `/kelola-toko/login`); ini hanya menyamarkan alamat, keamanan tetap di RLS. Situs tetap statis: pengecekan sesi, pembacaan data, dan unggah gambar terjadi di browser lewat Supabase Auth, PostgREST, dan Storage. Hak akses diatur di RLS, bukan di kode halaman.

1. Jalankan seluruh isi `supabase/step-05-admin.sql` di Supabase Dashboard → SQL Editor.
2. Buat akun di Authentication → Users → Add user. Halaman admin sengaja tidak menyediakan pendaftaran publik.
3. Daftarkan akun itu sebagai admin (ganti email dengan email akunmu):

   ```sql
   insert into public.admins (user_id)
   select id from auth.users where email = 'email-kamu@contoh.com';
   ```

4. Buka `/admin/login`, lalu masuk dengan email dan password akun tersebut. Tombol "Keluar" ada di kanan atas halaman admin.

Perubahan produk langsung tersimpan ke Supabase, tetapi **katalog toko dibangun saat build**. Produk baru atau perubahan belum muncul di `/` dan `/produk/...` sampai situs di-build ulang. Setelah selesai mengelola produk, jalankan `npm run deploy`.

Halaman admin memakai `noindex` dan tidak ditautkan dari header toko.

## Anti-pause Supabase (step-06)

Proyek Supabase pada paket gratis dapat di-pause otomatis bila tidak ada aktivitas selama beberapa hari. Karena situs ini statis, kunjungan pengunjung tidak menyentuh Supabase — yang memanggil Supabase hanya proses build. Akibatnya database bisa ter-pause meski toko masih dikunjungi.

Solusinya: Cloudflare Cron Trigger memanggil endpoint REST Supabase sekali sehari lewat Worker yang sama (`worker/index.ts`). Worker ini juga meneruskan request ke aset statis (`env.ASSETS.fetch`) sehingga perilaku situs tidak berubah.

1. Isi nilai Supabase untuk Worker di `wrangler.jsonc` bagian `vars`:
   - `SUPABASE_URL`: URL project (mis. `https://xxxx.supabase.co`)
   - `SUPABASE_KEY`: **publishable key** (aman ditaruh di config karena memang boleh di-expose), bukan `service_role`/secret key.
   Alternatif untuk nilai yang ingin dirahasiakan: `npx wrangler secret put NAMA_VAR` (lalu hapus dari `vars`).

2. Deploy seperti biasa: `npm run deploy`. Cron aktif setelah Worker ter-deploy.

3. Uji lokal (tanpa cron sungguhan, pakai mock/local Supabase):

   ```bash
   npx wrangler dev --test-scheduled --port 8787 --var SUPABASE_URL:http://127.0.0.1:54399 --var SUPABASE_KEY:dummy
   ```

   Di terminal lain, picu cron dan cek situs:

   ```bash
   curl "http://localhost:8787/__scheduled?cron=0+3+*+*+*"
   curl -I http://localhost:8787/
   ```

   Log `Ping Supabase OK: ...` menandakan ping berhasil. Status bukan 2xx akan melempar error agar terlihat gagal.

4. Cek di dasbor Cloudflare: Workers & Pages → pilih Worker → **Settings** → **Triggers** (lihat jadwal Cron) dan tab **Logs** / observability untuk hasil eksekusi cron.

Catatan: batas waktu pause pada free tier dapat berubah. Selalu cek ketentuan terbaru di halaman resmi Supabase (pricing/docs).

## Pembayaran Midtrans (step-07-midtrans)

Checkout WhatsApp tetap menjadi alur utama; langkah ini menambah tombol **Bayar online (sandbox)** yang memakai Midtrans Snap **SANDBOX saja** (endpoint `app.sandbox.midtrans.com` dan `api.sandbox.midtrans.com`). Harga tidak pernah dipercaya dari browser: Worker mengambil `slug`, `name`, dan `price` dari Supabase REST sebelum membuat transaksi.

1. Daftar akun gratis di [dashboard.midtrans.com/register](https://dashboard.midtrans.com/register). Environment Sandbox otomatis tersedia dan terpisah dari produksi; transaksi di sini hanya simulasi.
2. Ambil **Server Key** di Dashboard Sandbox → **Settings → Access Keys** (pastikan environment **Sandbox**). Menurut dokumentasi Midtrans, kunci hanya ditampilkan sekali saat dibuat, jadi langsung simpan. Kunci ini rahasia: **jangan** menaruhnya di variabel `PUBLIC_*`, di `.env`, atau di `wrangler.jsonc` bagian `vars`.
3. Jalankan lokal:
   - Salin `.dev.vars.example` ke `.dev.vars`, lalu isi `SUPABASE_URL`, `SUPABASE_KEY`, dan `MIDTRANS_SERVER_KEY` (Server Key Sandbox).
   - Jalankan `npm run build && npx wrangler dev`. **Astro dev (`npm run dev`) tidak menjalankan Worker**, jadi endpoint `/api/midtrans/*` tidak aktif di sana.
   - Buka `http://localhost:8787/keranjang`, isi nomor HP, lalu klik "Bayar online (sandbox)".
4. Deploy:
   - Isi `SUPABASE_URL` dan `SUPABASE_KEY` (publishable key) di `wrangler.jsonc` bagian `vars`.
   - Simpan Server Key sebagai rahasia: `npx wrangler secret put MIDTRANS_SERVER_KEY` (tempel Server Key Sandbox saat diminta).
   - Jalankan `npm run deploy`.
5. Uji pembayaran memakai kartu uji: nomor **4811 1111 1111 1114**, CVV **123**, OTP **112233**. **Jangan membayar transaksi sandbox dengan rekening asli.** Pesanan dan statusnya terlihat di dasbor Midtrans (Sandbox → Transaksi). Halaman kembali `/pembayaran` menanyakan status ke Worker hanya memakai `order_id` dari URL, bukan `transaction_status` dari URL.

Batasan: belum ada tabel pesanan di Supabase dan belum ada webhook Midtrans, jadi transaksi hanya tercatat di dasbor Midtrans dan keranjang dikosongkan setelah status `settlement` (atau `capture` dengan `fraud_status` `accept`). Untuk produksi tetap dibutuhkan pendaftaran merchant, key dan URL produksi, serta webhook untuk pencatatan pesanan yang andal.

Uji Worker tanpa Supabase/Midtrans asli: `npm test`.

## Versi alat (step-00-start, 21 November 2026)

- Node.js 26.7.0 (minimal 22.23.4, sesuai syarat Astro)
- npm 11.19.0
- Astro 7.4.13
- Wrangler 4.166.0

## Versi alat (step-05-admin, 18 Desember 2026)

- Node.js 26.7.0 (minimal 22.23.4, sesuai syarat Astro)
- npm 11.19.0
- Astro 7.4.13
- Wrangler 4.166.0
- @supabase/supabase-js 2.119.2

## Versi alat (step-06-anti-pause, 18 Desember 2026)

- Node.js 26.7.0 (minimal 22.23.4, sesuai syarat Astro)
- npm 11.19.0
- Astro 7.4.13
- Wrangler 4.166.0
- @supabase/supabase-js 2.119.2

## Versi alat (step-07-midtrans, 2 Januari 2027)

- Node.js 26.7.0 (minimal 22.23.4, sesuai syarat Astro)
- npm 11.19.0
- Astro 7.4.13
- Wrangler 4.166.0
- @supabase/supabase-js 2.119.2
