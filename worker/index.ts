// Worker untuk Cloudflare: sajikan aset statis + cron ping Supabase (anti-pause).

interface Env {
	ASSETS: { fetch(request: Request): Promise<Response> };
	SUPABASE_URL: string; // URL project Supabase, mis. https://xxxx.supabase.co
	SUPABASE_KEY: string; // publishable key (aman di-expose), bukan secret key
}

export default {
	async fetch(request: Request, env: Env): Promise<Response> {
		// Teruskan semua request ke aset statis (dist/) seperti sebelumnya.
		return env.ASSETS.fetch(request);
	},

	async scheduled(
		_controller: { cron: string; scheduledTime: number },
		env: Env,
		ctx: { waitUntil(promise: Promise<unknown>): void },
	): Promise<void> {
		// Ping tiap jam: satu ping per hari masih memicu peringatan pause.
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
