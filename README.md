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
| `step-06-anti-pause` | Menjaga proyek Supabase gratis agar tidak di-pause | rencana |
| `step-07-midtrans` | Pembayaran dengan Midtrans | rencana |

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
