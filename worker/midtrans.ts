// Endpoint Midtrans Snap (SANDBOX) untuk Worker Cloudflare.
// Harga produk selalu diambil dari Supabase, bukan dipercaya dari browser.

export interface Env {
	ASSETS: { fetch(request: Request): Promise<Response> };
	SUPABASE_URL: string; // URL project Supabase, mis. https://xxxx.supabase.co
	SUPABASE_KEY: string; // publishable key (aman di-expose), bukan secret key
	MIDTRANS_SERVER_KEY: string; // Server Key Sandbox — rahasia, lewat .dev.vars / wrangler secret
}

const URL_SNAP = 'https://app.sandbox.midtrans.com/snap/v1/transactions';
const URL_STATUS = 'https://api.sandbox.midtrans.com/v2';
const POLA_SLUG = /^[a-z0-9-]+$/;
const POLA_ORDER_ID = /^toko-[0-9a-f-]{36}$/;

type ItemPermintaan = { slug: string; qty: number };
type DataTransaksi = {
	items: ItemPermintaan[];
	nama: string;
	telepon: string;
	alamat: string;
	catatan: string;
};
type Produk = { slug: string; name: string; price: number };

/** Balas error JSON dengan pesan yang aman ditampilkan ke pembeli. */
function balasError(status: number, pesan: string): Response {
	return Response.json({ error: pesan }, { status });
}

/** Catat detail kegagalan di log Worker, balas pesan umum ke browser. */
async function gagalLayanan(label: string, res: Response): Promise<Response> {
	const body = await res.text().catch(() => '');
	console.error(`${label} gagal: ${res.status} ${res.statusText} ${body}`.trim());
	return balasError(502, 'Layanan pembayaran sedang tidak tersedia. Coba lagi nanti.');
}

/** Susun header Authorization Basic untuk Sandbox Midtrans. */
function otorisasiMidtrans(env: Env): string | null {
	const kunci = env.MIDTRANS_SERVER_KEY?.trim();
	if (!kunci) {
		console.error(
			'MIDTRANS_SERVER_KEY kosong. Isi di .dev.vars (lokal) atau jalankan: npx wrangler secret put MIDTRANS_SERVER_KEY',
		);
		return null;
	}
	return `Basic ${btoa(kunci + ':')}`;
}

/** Validasi body /api/midtrans/transaksi. Harga dari browser sengaja diabaikan. */
function validasiTransaksi(mentah: unknown): { data?: DataTransaksi; error?: string } {
	if (!mentah || typeof mentah !== 'object' || Array.isArray(mentah)) {
		return { error: 'Isi permintaan harus berupa objek JSON.' };
	}
	const body = mentah as Record<string, unknown>;

	if (!Array.isArray(body.items) || body.items.length < 1 || body.items.length > 50) {
		return { error: 'Keranjang harus berisi 1 sampai 50 item.' };
	}

	const items: ItemPermintaan[] = [];
	const sudahAda = new Set<string>();
	for (const entri of body.items) {
		if (!entri || typeof entri !== 'object' || Array.isArray(entri)) {
			return { error: 'Format item keranjang tidak valid.' };
		}
		const item = entri as Record<string, unknown>;
		if (typeof item.slug !== 'string' || !POLA_SLUG.test(item.slug)) {
			return { error: 'Slug produk tidak valid.' };
		}
		if (sudahAda.has(item.slug)) {
			return { error: 'Ada produk ganda di keranjang.' };
		}
		sudahAda.add(item.slug);

		if (
			typeof item.qty !== 'number' ||
			!Number.isInteger(item.qty) ||
			item.qty < 1 ||
			item.qty > 99
		) {
			return { error: 'Jumlah tiap produk harus berupa bilangan bulat antara 1 sampai 99.' };
		}
		items.push({ slug: item.slug, qty: item.qty });
	}

	const nama = typeof body.nama === 'string' ? body.nama.trim() : '';
	if (!nama) return { error: 'Nama wajib diisi.' };
	if (nama.length > 50) return { error: 'Nama maksimal 50 karakter.' };

	const telepon = typeof body.telepon === 'string' ? body.telepon.trim() : '';
	if (!telepon) return { error: 'Nomor HP wajib diisi untuk pembayaran online.' };
	if (telepon.length > 20) return { error: 'Nomor HP maksimal 20 karakter.' };

	const alamat = typeof body.alamat === 'string' ? body.alamat.trim() : '';
	if (!alamat) return { error: 'Alamat pengiriman wajib diisi.' };
	if (alamat.length > 200) return { error: 'Alamat maksimal 200 karakter.' };

	let catatan = '';
	if (body.catatan !== undefined && body.catatan !== null) {
		if (typeof body.catatan !== 'string') return { error: 'Catatan harus berupa teks.' };
		catatan = body.catatan.trim();
		if (catatan.length > 200) return { error: 'Catatan maksimal 200 karakter.' };
	}

	return { data: { items, nama, telepon, alamat, catatan } };
}

/** Ambil slug, name, price dari Supabase REST berdasarkan daftar slug. */
async function ambilProduk(slugs: string[], env: Env): Promise<Produk[] | Response> {
	const base = env.SUPABASE_URL.replace(/\/$/, '');
	const daftar = slugs.map((slug) => encodeURIComponent(slug)).join(',');
	const url = `${base}/rest/v1/products?select=slug,name,price&slug=in.(${daftar})`;

	let res: Response;
	try {
		res = await fetch(url, { headers: { apikey: env.SUPABASE_KEY } });
	} catch (err) {
		console.error('Pengambilan produk dari Supabase gagal:', err);
		return balasError(502, 'Layanan pembayaran sedang tidak tersedia. Coba lagi nanti.');
	}
	if (!res.ok) return gagalLayanan('Supabase', res);

	let baris: unknown;
	try {
		baris = await res.json();
	} catch (err) {
		console.error('Respons Supabase bukan JSON:', err);
		return balasError(502, 'Layanan pembayaran sedang tidak tersedia. Coba lagi nanti.');
	}
	if (!Array.isArray(baris)) {
		console.error('Respons Supabase tidak berupa array:', baris);
		return balasError(502, 'Layanan pembayaran sedang tidak tersedia. Coba lagi nanti.');
	}

	const hasil: Produk[] = [];
	for (const entri of baris) {
		if (!entri || typeof entri !== 'object' || Array.isArray(entri)) continue;
		const produk = entri as Record<string, unknown>;
		if (typeof produk.slug !== 'string') continue;
		hasil.push({
			slug: produk.slug,
			name: typeof produk.name === 'string' ? produk.name : '',
			price: typeof produk.price === 'number' ? produk.price : NaN,
		});
	}

	for (const slug of slugs) {
		const cocok = hasil.find((produk) => produk.slug === slug);
		if (!cocok) {
			return balasError(400, 'Ada produk di keranjang yang tidak ditemukan. Muat ulang keranjang.');
		}
		if (typeof cocok.name !== 'string' || !cocok.name || !Number.isInteger(cocok.price) || cocok.price <= 0) {
			console.error(`Harga produk "${slug}" tidak valid:`, cocok.price);
			return balasError(500, 'Harga produk tidak valid. Hubungi pemilik toko.');
		}
	}

	return hasil;
}

/** Buat transaksi Snap dan kembalikan redirect_url. */
async function tanganiTransaksi(request: Request, env: Env): Promise<Response> {
	if (request.method !== 'POST') {
		return balasError(405, 'Metode tidak diizinkan.');
	}

	let mentah: unknown;
	try {
		mentah = await request.json();
	} catch {
		return balasError(400, 'Isi permintaan harus berupa JSON yang valid.');
	}

	const { data, error } = validasiTransaksi(mentah);
	if (error || !data) return balasError(400, error ?? 'Data pemesanan tidak valid.');

	const authorization = otorisasiMidtrans(env);
	if (!authorization) return balasError(500, 'Konfigurasi pembayaran belum lengkap.');

	const produk = await ambilProduk(
		data.items.map((item) => item.slug),
		env,
	);
	if (produk instanceof Response) return produk;

	const berdasarkanSlug = new Map(produk.map((item) => [item.slug, item]));
	const itemDetails = data.items.map((item) => {
		const cocok = berdasarkanSlug.get(item.slug)!;
		return {
			id: item.slug.slice(0, 50),
			name: cocok.name.slice(0, 50),
			price: cocok.price,
			quantity: item.qty,
		};
	});
	const grossAmount = itemDetails.reduce((total, item) => total + item.price * item.quantity, 0);
	const bodyMidtrans: Record<string, unknown> = {
		transaction_details: {
			order_id: `toko-${crypto.randomUUID()}`,
			gross_amount: grossAmount,
		},
		item_details: itemDetails,
		customer_details: {
			first_name: data.nama,
			phone: data.telepon,
			shipping_address: {
				first_name: data.nama,
				phone: data.telepon,
				address: data.alamat,
				country_code: 'IDN',
			},
		},
		callbacks: { finish: `${new URL(request.url).origin}/pembayaran` },
	};
	if (data.catatan) bodyMidtrans.custom_field1 = data.catatan;

	let res: Response;
	try {
		res = await fetch(URL_SNAP, {
			method: 'POST',
			headers: {
				Accept: 'application/json',
				'Content-Type': 'application/json',
				Authorization: authorization,
			},
			body: JSON.stringify(bodyMidtrans),
		});
	} catch (err) {
		console.error('Permintaan Snap Midtrans gagal:', err);
		return balasError(502, 'Layanan pembayaran sedang tidak tersedia. Coba lagi nanti.');
	}
	if (!res.ok) return gagalLayanan('Snap Midtrans', res);

	let hasil: unknown;
	try {
		hasil = await res.json();
	} catch (err) {
		console.error('Respons Snap Midtrans bukan JSON:', err);
		return balasError(502, 'Layanan pembayaran sedang tidak tersedia. Coba lagi nanti.');
	}
	const redirectUrl = hasil && typeof hasil === 'object' ? (hasil as Record<string, unknown>).redirect_url : null;
	if (typeof redirectUrl !== 'string' || !redirectUrl) {
		console.error('Snap Midtrans tidak mengembalikan redirect_url:', hasil);
		return balasError(502, 'Layanan pembayaran sedang tidak tersedia. Coba lagi nanti.');
	}

	return Response.json({ redirect_url: redirectUrl }, { status: 201 });
}

/** Tanya status transaksi ke Midtrans; hanya status dan fraud yang diteruskan. */
async function tanganiStatus(request: Request, env: Env): Promise<Response> {
	if (request.method !== 'GET') {
		return balasError(405, 'Metode tidak diizinkan.');
	}

	const orderId = new URL(request.url).searchParams.get('order_id') ?? '';
	if (!POLA_ORDER_ID.test(orderId)) {
		return balasError(400, 'Nomor pesanan tidak valid.');
	}

	const authorization = otorisasiMidtrans(env);
	if (!authorization) return balasError(500, 'Konfigurasi pembayaran belum lengkap.');

	let res: Response;
	try {
		res = await fetch(`${URL_STATUS}/${orderId}/status`, {
			headers: {
				Accept: 'application/json',
				Authorization: authorization,
			},
		});
	} catch (err) {
		console.error('Pengecekan status Midtrans gagal:', err);
		return balasError(502, 'Status pembayaran belum bisa diperiksa. Coba lagi nanti.');
	}
	if (!res.ok) return gagalLayanan('Status Midtrans', res);

	let hasil: unknown;
	try {
		hasil = await res.json();
	} catch (err) {
		console.error('Respons status Midtrans bukan JSON:', err);
		return balasError(502, 'Status pembayaran belum bisa diperiksa. Coba lagi nanti.');
	}
	const data = hasil && typeof hasil === 'object' ? (hasil as Record<string, unknown>) : {};

	// Midtrans kadang membalas HTTP 200 dengan status_code "404" untuk order yang tidak ada.
	if (String(data.status_code ?? '') === '404') {
		return balasError(404, 'Pesanan tidak ditemukan di Midtrans.');
	}

	return Response.json(
		{
			status: typeof data.transaction_status === 'string' ? data.transaction_status : null,
			fraud: typeof data.fraud_status === 'string' ? data.fraud_status : null,
		},
		{ headers: { 'Cache-Control': 'no-store' } },
	);
}

/** Tangani endpoint Midtrans; kembalikan null bila path bukan milik endpoint ini. */
export async function tanganiMidtrans(request: Request, env: Env): Promise<Response | null> {
	const path = new URL(request.url).pathname;
	if (path === '/api/midtrans/transaksi') return tanganiTransaksi(request, env);
	if (path === '/api/midtrans/status') return tanganiStatus(request, env);
	return null;
}
