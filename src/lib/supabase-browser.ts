import { createClient } from '@supabase/supabase-js';

// Client khusus browser: sesi disimpan supaya tetap login saat pindah halaman.
// Client di supabase.ts dipakai saat build, jadi sengaja tetap persistSession: false.
const url = import.meta.env.PUBLIC_SUPABASE_URL;
const key = import.meta.env.PUBLIC_SUPABASE_KEY;

if (!url || !key) {
	throw new Error(
		'PUBLIC_SUPABASE_URL dan PUBLIC_SUPABASE_KEY harus diisi di file .env',
	);
}

export const supabaseBrowser = createClient(url, key, {
	auth: {
		persistSession: true,
		autoRefreshToken: true,
		detectSessionInUrl: false, // admin masuk memakai email + password saja
		storageKey: 'toko-online-admin-auth',
	},
});
