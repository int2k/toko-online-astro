// Worker untuk Cloudflare: sajikan aset statis + endpoint Midtrans + cron ping Supabase (anti-pause).
import { tanganiMidtrans, type Env } from './midtrans';

export default {
	async fetch(request: Request, env: Env): Promise<Response> {
		// Endpoint pembayaran ditangani Worker; path lain tetap ke aset statis (dist/).
		const respons = await tanganiMidtrans(request, env);
		if (respons) return respons;
		return env.ASSETS.fetch(request);
	},

	async scheduled(
		_controller: { cron: string; scheduledTime: number },
		env: Env,
		ctx: { waitUntil(promise: Promise<unknown>): void },
	): Promise<void> {
		// Ping sekali sehari supaya proyek Supabase free tidak di-pause.
		ctx.waitUntil(pingSupabase(env));
	},
};

async function pingSupabase(env: Env): Promise<void> {
	const base = env.SUPABASE_URL.replace(/\/$/, '');
	const url = `${base}/rest/v1/products?select=id&limit=1`;
	const res = await fetch(url, {
		headers: {
			apikey: env.SUPABASE_KEY,
		},
	});

	if (!res.ok) {
		// Lempar error supaya kegagalan terlihat di log/dasbor Cron Cloudflare.
		const body = await res.text().catch(() => '');
		throw new Error(`Ping Supabase gagal: ${res.status} ${res.statusText} ${body}`.trim());
	}

	console.log(`Ping Supabase OK: ${res.status}`);
}
