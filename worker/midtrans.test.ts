// Uji endpoint Midtrans dengan fetch yang di-mock (tanpa Supabase/Midtrans asli).
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { tanganiMidtrans, type Env } from './midtrans.ts';

type PanggilanFetch = { url: string; init?: RequestInit };

const ENV: Env = {
	ASSETS: { fetch: async () => new Response('aset') },
	SUPABASE_URL: 'https://contoh.supabase.co',
	SUPABASE_KEY: 'publishable-dummy',
	MIDTRANS_SERVER_KEY: 'SB-Mid-server-dummy',
};

const ORDER_ID = 'toko-12345678-1234-4abc-8def-1234567890ab';

/** Pasang handler fetch palsu dan kembalikan daftar panggilan yang terjadi. */
async function denganFetch(
	handler: (input: Parameters<typeof fetch>[0], init?: RequestInit) => Promise<Response>,
	uji: (panggilan: PanggilanFetch[]) => Promise<void>,
): Promise<void> {
	const asli = globalThis.fetch;
	const panggilan: PanggilanFetch[] = [];
	globalThis.fetch = (async (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
		const url =
			typeof input === 'string'
				? input
				: input instanceof URL
					? input.toString()
					: (input as Request).url;
		panggilan.push({ url, init });
		return handler(input, init);
	}) as typeof fetch;

	try {
		await uji(panggilan);
	} finally {
		globalThis.fetch = asli;
	}
}

function postTransaksi(body: unknown, url = 'https://toko.contoh/api/midtrans/transaksi'): Request {
	return new Request(url, {
		method: 'POST',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify(body),
	});
}

function isiBody(res: Response): Promise<Record<string, unknown>> {
	return res.json() as Promise<Record<string, unknown>>;
}

describe('POST /api/midtrans/transaksi', () => {
	it('mengabaikan harga kiriman browser dan menghitung gross_amount dari harga Supabase', async () => {
		await denganFetch(
			async (input) => {
				const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
				if (url.startsWith('https://contoh.supabase.co/rest/v1/products')) {
					return Response.json([
						{ slug: 'kaos', name: 'Kaos Katun', price: 75000 },
						{ slug: 'topi', name: 'Topi Cap', price: 25000 },
					]);
				}
				if (url === 'https://app.sandbox.midtrans.com/snap/v1/transactions') {
					return Response.json({ redirect_url: 'https://app.sandbox.midtrans.com/snap/uji' });
				}
				throw new Error(`URL tak terduga: ${url}`);
			},
			async (panggilan) => {
				const res = await tanganiMidtrans(
					postTransaksi({
						items: [
							{ slug: 'kaos', qty: 2, price: 1, name: 'Dari browser' },
							{ slug: 'topi', qty: 1, price: 1 },
						],
						nama: 'Andi',
						telepon: '08123456789',
						alamat: 'Jalan Contoh 1',
						catatan: 'Kirim siang',
					}),
					ENV,
				);

				assert.equal(res?.status, 201);
				assert.deepEqual(await isiBody(res!), {
					redirect_url: 'https://app.sandbox.midtrans.com/snap/uji',
				});
				assert.equal(panggilan.length, 2);

				const supabase = panggilan[0];
				assert.equal(
					supabase.url,
					'https://contoh.supabase.co/rest/v1/products?select=slug,name,price&slug=in.(kaos,topi)',
				);
				assert.equal((supabase.init?.headers as Record<string, string>).apikey, ENV.SUPABASE_KEY);

				const snap = panggilan[1];
				assert.equal(snap.url, 'https://app.sandbox.midtrans.com/snap/v1/transactions');
				const headers = snap.init?.headers as Record<string, string>;
				assert.equal(headers.Authorization, `Basic ${btoa(ENV.MIDTRANS_SERVER_KEY + ':')}`);
				assert.equal(headers.Accept, 'application/json');
				assert.equal(headers['Content-Type'], 'application/json');

				const kiriman = JSON.parse(String(snap.init?.body)) as Record<string, unknown>;
				const transaksi = kiriman.transaction_details as Record<string, unknown>;
				assert.match(String(transaksi.order_id), /^toko-[0-9a-f-]{36}$/);
				assert.equal(transaksi.gross_amount, 175000);
				assert.deepEqual(kiriman.item_details, [
					{ id: 'kaos', name: 'Kaos Katun', price: 75000, quantity: 2 },
					{ id: 'topi', name: 'Topi Cap', price: 25000, quantity: 1 },
				]);
				assert.deepEqual(kiriman.customer_details, {
					first_name: 'Andi',
					phone: '08123456789',
					shipping_address: {
						first_name: 'Andi',
						phone: '08123456789',
						address: 'Jalan Contoh 1',
						country_code: 'IDN',
					},
				});
				assert.equal(kiriman.custom_field1, 'Kirim siang');
				assert.deepEqual(kiriman.callbacks, { finish: 'https://toko.contoh/pembayaran' });
			},
		);
	});

	it('menolak qty tidak valid tanpa memanggil fetch', async () => {
		const qtyTidakValid: unknown[] = [0, -1, 100, 1.5, '2', null];

		await denganFetch(
			async () => {
				throw new Error('fetch tidak boleh dipanggil');
			},
			async (panggilan) => {
				for (const qty of qtyTidakValid) {
					const res = await tanganiMidtrans(
						postTransaksi({
							items: [{ slug: 'kaos', qty }],
							nama: 'Andi',
							telepon: '08123456789',
							alamat: 'Jalan Contoh 1',
						}),
						ENV,
					);
					assert.equal(res?.status, 400);
					assert.ok(typeof (await isiBody(res!)).error === 'string');
				}
				assert.equal(panggilan.length, 0);
			},
		);
	});

	it('menolak produk yang tidak ditemukan di Supabase', async () => {
		await denganFetch(
			async () => Response.json([{ slug: 'kaos', name: 'Kaos Katun', price: 75000 }]),
			async (panggilan) => {
				const res = await tanganiMidtrans(
					postTransaksi({
						items: [
							{ slug: 'kaos', qty: 1 },
							{ slug: 'produk-hilang', qty: 1 },
						],
						nama: 'Andi',
						telepon: '08123456789',
						alamat: 'Jalan Contoh 1',
					}),
					ENV,
				);

				assert.equal(res?.status, 400);
				assert.ok(typeof (await isiBody(res!)).error === 'string');
				assert.equal(panggilan.length, 1);
				assert.ok(panggilan[0].url.includes('supabase.co'));
			},
		);
	});

	it('mengembalikan 405 untuk method selain POST', async () => {
		const res = await tanganiMidtrans(
			new Request('https://toko.contoh/api/midtrans/transaksi'),
			ENV,
		);
		assert.equal(res?.status, 405);
	});

	it('mengembalikan 500 bila MIDTRANS_SERVER_KEY kosong', async () => {
		const res = await tanganiMidtrans(
			postTransaksi({
				items: [{ slug: 'kaos', qty: 1 }],
				nama: 'Andi',
				telepon: '08123456789',
				alamat: 'Jalan Contoh 1',
			}),
			{ ...ENV, MIDTRANS_SERVER_KEY: '' },
		);
		assert.equal(res?.status, 500);
	});
});

describe('GET /api/midtrans/status', () => {
	it('hanya mengembalikan status dan fraud', async () => {
		await denganFetch(
			async () =>
				Response.json({
					status_code: '200',
					status_message: 'Success',
					transaction_id: 'abc',
					order_id: ORDER_ID,
					gross_amount: '75000.00',
					transaction_status: 'settlement',
					fraud_status: 'accept',
					payment_type: 'credit_card',
				}),
			async (panggilan) => {
				const res = await tanganiMidtrans(
					new Request(`https://toko.contoh/api/midtrans/status?order_id=${ORDER_ID}`),
					ENV,
				);

				assert.equal(res?.status, 200);
				assert.equal(res?.headers.get('Cache-Control'), 'no-store');
				assert.deepEqual(await isiBody(res!), { status: 'settlement', fraud: 'accept' });
				assert.equal(
					panggilan[0].url,
					`https://api.sandbox.midtrans.com/v2/${ORDER_ID}/status`,
				);
				assert.equal(
					(panggilan[0].init?.headers as Record<string, string>).Authorization,
					`Basic ${btoa(ENV.MIDTRANS_SERVER_KEY + ':')}`,
				);
			},
		);
	});

	it('menolak order_id tidak valid tanpa memanggil fetch', async () => {
		await denganFetch(
			async () => {
				throw new Error('fetch tidak boleh dipanggil');
			},
			async (panggilan) => {
				for (const orderId of ['', 'bukan-uuid', 'toko-123', 'toko-ZZZZZZZZ-1234-4abc-8def-1234567890ab']) {
					const res = await tanganiMidtrans(
						new Request(`https://toko.contoh/api/midtrans/status?order_id=${orderId}`),
						ENV,
					);
					assert.equal(res?.status, 400);
				}
				assert.equal(panggilan.length, 0);
			},
		);
	});

	it('membalas 404 bila Midtrans memberi status_code "404" pada HTTP 200', async () => {
		await denganFetch(
			async () => Response.json({ status_code: '404', status_message: 'Not Found' }),
			async () => {
				const res = await tanganiMidtrans(
					new Request(`https://toko.contoh/api/midtrans/status?order_id=${ORDER_ID}`),
					ENV,
				);
				assert.equal(res?.status, 404);
			},
		);
	});

	it('mengembalikan 405 untuk method selain GET', async () => {
		const res = await tanganiMidtrans(
			new Request(`https://toko.contoh/api/midtrans/status?order_id=${ORDER_ID}`, {
				method: 'POST',
			}),
			ENV,
		);
		assert.equal(res?.status, 405);
	});
});

describe('perutean', () => {
	it('mengembalikan null untuk path selain endpoint Midtrans', async () => {
		const res = await tanganiMidtrans(new Request('https://toko.contoh/keranjang'), ENV);
		assert.equal(res, null);
	});
});
