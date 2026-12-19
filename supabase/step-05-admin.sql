-- Step 05 — Admin: batasi tulis produk dan gambar ke akun yang terdaftar di public.admins.
-- Jalankan seluruh isi file ini di Supabase Dashboard → SQL Editor.

-- 1. Tabel daftar admin. Satu akun = satu baris; kalau akun dihapus, baris ikut hilang.
create table if not exists public.admins (
	user_id uuid primary key references auth.users (id) on delete cascade
);

alter table public.admins enable row level security;

-- User hanya boleh melihat barisnya sendiri. Sengaja tidak ada policy INSERT:
-- admin didaftarkan lewat SQL Editor, bukan lewat halaman aplikasi.
drop policy if exists "Admin melihat barisnya sendiri" on public.admins;
create policy "Admin melihat barisnya sendiri"
on public.admins
for select
to authenticated
using ((select auth.uid()) = user_id);

grant select on public.admins to authenticated;

-- 2. Pen-gecek admin. SECURITY DEFINER membuat fungsi membaca public.admins
--    sebagai pembuatnya, jadi tidak terhalang RLS. search_path dikosongkan supaya
--    nama tabel di dalam fungsi tidak bisa disusupi.
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
	select exists (
		select 1
		from public.admins
		where user_id = (select auth.uid())
	);
$$;

revoke all on function public.is_admin() from public;
grant execute on function public.is_admin() to authenticated;

-- 3. Products. Policy SELECT publik dari step-01 sengaja tidak diubah.
--    Tambah/ubah/hapus hanya untuk user terautentikasi yang lolos public.is_admin().
-- Admin yang login memakai role authenticated, bukan anon. Grant & policy baca
-- dari step-01 hanya untuk anon, jadi authenticated perlu SELECT sendiri;
-- tanpa ini muncul "permission denied for table products".
grant select, insert, update, delete on public.products to authenticated;

drop policy if exists "Produk bisa dibaca user login" on public.products;
create policy "Produk bisa dibaca user login"
on public.products
for select
to authenticated
using (true);

drop policy if exists "Admin menambah produk" on public.products;
create policy "Admin menambah produk"
on public.products
for insert
to authenticated
with check ((select public.is_admin()));

drop policy if exists "Admin mengubah produk" on public.products;
create policy "Admin mengubah produk"
on public.products
for update
to authenticated
using ((select public.is_admin()))
with check ((select public.is_admin()));

drop policy if exists "Admin menghapus produk" on public.products;
create policy "Admin menghapus produk"
on public.products
for delete
to authenticated
using ((select public.is_admin()));

-- 4. Storage bucket products. Policy SELECT publik dari step-01 tetap dipakai;
--    yang dibatasi hanya unggah, ganti, dan hapus objek.
-- remove() di Storage butuh izin baca objek juga.
drop policy if exists "Admin melihat gambar produk" on storage.objects;
create policy "Admin melihat gambar produk"
on storage.objects
for select
to authenticated
using (
	bucket_id = 'products'
	and (select public.is_admin())
);

drop policy if exists "Admin mengunggah gambar produk" on storage.objects;
create policy "Admin mengunggah gambar produk"
on storage.objects
for insert
to authenticated
with check (
	bucket_id = 'products'
	and (select public.is_admin())
);

drop policy if exists "Admin mengganti gambar produk" on storage.objects;
create policy "Admin mengganti gambar produk"
on storage.objects
for update
to authenticated
using (
	bucket_id = 'products'
	and (select public.is_admin())
)
with check (
	bucket_id = 'products'
	and (select public.is_admin())
);

drop policy if exists "Admin menghapus gambar produk" on storage.objects;
create policy "Admin menghapus gambar produk"
on storage.objects
for delete
to authenticated
using (
	bucket_id = 'products'
	and (select public.is_admin())
);

-- 5. Contoh mendaftarkan admin. Buat akun dulu di
--    Authentication → Users → Add user, lalu ganti email di bawah ini.
-- insert into public.admins (user_id) select id from auth.users where email = 'email-kamu@contoh.com';

-- 6. Cek: akun mana yang sudah admin? Kalau kolom admin = false untuk email yang
--    dipakai login, tambah/ubah/hapus produk akan ditolak RLS.
-- select u.email, a.user_id is not null as admin
-- from auth.users u left join public.admins a on a.user_id = u.id;
