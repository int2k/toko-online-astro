// Alamat halaman admin, bisa diganti lewat PUBLIC_ADMIN_PATH di .env (default: admin).
// Ini hanya menyamarkan alamat; keamanan data tetap di RLS.
const RESERVED = ['produk', 'keranjang', 'pembayaran', 'api'];

export const ADMIN_PATH = (import.meta.env.PUBLIC_ADMIN_PATH || 'admin').replace(/^\/+|\/+$/g, '');

if (!/^[a-z0-9-]+$/.test(ADMIN_PATH) || RESERVED.includes(ADMIN_PATH)) {
	throw new Error(
		`PUBLIC_ADMIN_PATH "${ADMIN_PATH}" tidak valid: pakai huruf kecil, angka, atau tanda -, dan jangan ${RESERVED.join('/')}`,
	);
}
