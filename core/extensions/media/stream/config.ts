export interface MediaStreamConfig {
	ticketTtlSeconds: number;
	ticketSecret?: string;
	windowBytes: number;
	windowCacheBytes: number;
	streamsPerTicket: number;
	streamsPerClient: number;
	trustedProxyHops: number;
	cacheDir?: string;
	cacheMaxBytes: number;
	maxDownloads: number;
}

export const MEDIA_STREAM_ENV = [
	"MEDIA_TICKET_TTL",
	"MEDIA_TICKET_SECRET",
	"MEDIA_RANGE_WINDOW_MB",
	"MEDIA_WINDOW_CACHE_MB",
	"MEDIA_STREAMS_PER_TICKET",
	"MEDIA_STREAMS_PER_CLIENT",
	"MEDIA_CACHE_DIR",
	"MEDIA_CACHE_MAX_MB",
	"MEDIA_MAX_DOWNLOADS",
	"TRUSTED_PROXY_HOPS",
] as const;

const MB = 1024 * 1024;
const DURATION_UNITS = { s: 1, m: 60, h: 3600 } as const;

type EnvName = (typeof MEDIA_STREAM_ENV)[number];
type Env = (name: EnvName) => string | undefined;

const readInteger = (env: Env, name: EnvName, fallback: number, min = 1): number => {
	const value = env(name);
	if (!value) return fallback;
	const parsed = Number(value);
	if (!Number.isSafeInteger(parsed) || parsed < min)
		throw new Error(`${name} must be an integer of at least ${min}, got "${value}"`);
	return parsed;
};

const readDuration = (env: Env, name: EnvName, fallbackSeconds: number): number => {
	const value = env(name);
	if (!value) return fallbackSeconds;
	const match = /^(\d+)([smh]?)$/.exec(value.trim());
	const seconds = match ? Number(match[1]) * DURATION_UNITS[(match[2] || "s") as keyof typeof DURATION_UNITS] : 0;
	if (!Number.isSafeInteger(seconds) || seconds <= 0)
		throw new Error(`${name} must be a duration like 30m, got "${value}"`);
	return seconds;
};

export const readTrustedProxyHops = (env: Env, fallback = 0): number =>
	readInteger(env, "TRUSTED_PROXY_HOPS", fallback, 0);

// A media host stands behind one reverse proxy: without a trusted hop every anonymous viewer shares the proxy's limit.
const MEDIA_PROXY_HOPS = 1;

export const readMediaStreamConfig = (env: Env): MediaStreamConfig => ({
	ticketTtlSeconds: readDuration(env, "MEDIA_TICKET_TTL", 30 * 60),
	ticketSecret: env("MEDIA_TICKET_SECRET") || undefined,
	windowBytes: readInteger(env, "MEDIA_RANGE_WINDOW_MB", 8) * MB,
	windowCacheBytes: readInteger(env, "MEDIA_WINDOW_CACHE_MB", 256) * MB,
	streamsPerTicket: readInteger(env, "MEDIA_STREAMS_PER_TICKET", 6),
	streamsPerClient: readInteger(env, "MEDIA_STREAMS_PER_CLIENT", 16),
	trustedProxyHops: readTrustedProxyHops(env, MEDIA_PROXY_HOPS),
	cacheDir: env("MEDIA_CACHE_DIR") || undefined,
	cacheMaxBytes: readInteger(env, "MEDIA_CACHE_MAX_MB", 10 * 1024) * MB,
	maxDownloads: readInteger(env, "MEDIA_MAX_DOWNLOADS", 2),
});
