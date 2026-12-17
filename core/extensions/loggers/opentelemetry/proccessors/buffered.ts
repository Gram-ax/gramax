import { type Context, SpanStatusCode } from "@opentelemetry/api";
import { ExportResultCode } from "@opentelemetry/core";
import type * as sdk from "@opentelemetry/sdk-trace-base";
import { isLevelEnabled, Level, SpanAttribute, SpanState } from "../span";

const RECENT_BUFFER_CAPACITY = 200;
const FLUSH_INTERVAL_MS = 250;
const FLUSH_SIZE = 500;
const NOISY_SPANS_PER_SECOND = 50;
const SAME_ERRORS_PER_MINUTE = 5;
// An error message carries paths and ids: most keys are seen once, and their windows are dropped once over.
const RATES_SWEPT_ABOVE = 1000;
const SHORTEST_RATE_WINDOW_MS = 1000;

const levelOf = (span: sdk.ReadableSpan) => (span.attributes[SpanAttribute.Level] as Level) ?? Level.Commands;

/** The start of an operation worth finding after a crash; file-level spans come too often to announce. */
// A logged failure starts and ends in one call, and so does a span of an instrumentation, which sets no level.
const isAnnounced = (span: sdk.ReadableSpan) =>
	span.attributes[SpanAttribute.Level] !== undefined &&
	isLevelEnabled(levelOf(span), Level.Important) &&
	span.attributes[SpanAttribute.Severity] === undefined;

// The span goes on while the record waits for the timer: what it gains later belongs to its end record.
const startRecord = (span: sdk.ReadableSpan): sdk.ReadableSpan =>
	Object.create(span, {
		attributes: { value: { ...span.attributes, [SpanAttribute.State]: SpanState.Started } },
		duration: { value: [0, 0] },
		status: { value: { code: SpanStatusCode.UNSET } },
		events: { value: [] },
	});

/**
 * Hands spans to the exporters in small batches, on a timer: an operation is on disk while it runs, and encoding and
 * IPC stay off the code being traced. What repeats too often is counted, not written, and the next one written
 * carries the count: file-level spans per second, the same error of the same span per minute.
 */
export default class BufferedSpanProcessor implements sdk.SpanProcessor {
	private _queue: sdk.ReadableSpan[] = [];
	private _flushTimer: ReturnType<typeof setTimeout> | undefined;
	private _recent: sdk.ReadableSpan[] = [];
	private _rates = new Map<string, { windowStart: number; windowMs: number; written: number; skipped: number }>();
	// A burst of distinct errors would walk the whole map once per new key: nothing expires sooner than a window.
	private _ratesSweptAt = Number.NEGATIVE_INFINITY;
	/** Spans whose start is written: their end is too, or the log shows them running when the app died. */
	private _announced = new WeakSet<sdk.ReadableSpan>();

	constructor(private _exporters: sdk.SpanExporter[]) {}

	onStart(span: sdk.Span, _parentContext: Context): void {
		const started = span as unknown as sdk.ReadableSpan;
		if (!isAnnounced(started)) return;
		this._announced.add(started);
		this._enqueue(startRecord(started));
		// A frozen page never fires the timer: the command it froze in has to leave before its code runs.
		if (levelOf(started) === Level.Commands) void this.forceFlush();
	}

	onEnd(span: sdk.ReadableSpan): void {
		this._pushRecent(span);
		if (this._passesRateLimit(span)) this._enqueue(span);
	}

	getRecent(): sdk.ReadableSpan[] {
		return this._recent.slice();
	}

	forceFlush(): Promise<void> {
		clearTimeout(this._flushTimer);
		this._flushTimer = undefined;
		if (this._queue.length === 0) return Promise.resolve();

		const batch = this._queue;
		this._queue = [];
		for (const exporter of this._exporters) {
			exporter.export(batch, (result) => {
				if (result.code !== ExportResultCode.SUCCESS) console.error("failed to export spans", result.error);
			});
		}
		return Promise.resolve();
	}

	shutdown(): Promise<void> {
		return this.forceFlush();
	}

	private _enqueue(span: sdk.ReadableSpan): void {
		this._queue.push(span);
		if (this._queue.length >= FLUSH_SIZE) void this.forceFlush();
		else this._flushTimer ??= setTimeout(() => void this.forceFlush(), FLUSH_INTERVAL_MS);
	}

	private _passesRateLimit(span: sdk.ReadableSpan): boolean {
		if (this._announced.delete(span)) return true;
		if (span.status.code === SpanStatusCode.ERROR) {
			const firstLine = span.status.message?.split("\n", 1)[0].slice(0, 80);
			return this._takeFromLimit(span, `${span.name} ${firstLine}`, SAME_ERRORS_PER_MINUTE, 60_000);
		}
		if (isLevelEnabled(levelOf(span), Level.Internal)) return true;
		return this._takeFromLimit(span, span.name, NOISY_SPANS_PER_SECOND, 1000);
	}

	private _takeFromLimit(span: sdk.ReadableSpan, key: string, limit: number, windowMs: number): boolean {
		const now = Date.now();
		let rate = this._rates.get(key);
		if (!rate) {
			if (this._rates.size >= RATES_SWEPT_ABOVE && now - this._ratesSweptAt >= SHORTEST_RATE_WINDOW_MS)
				this._sweepRates(now);
			rate = { skipped: 0, windowStart: now, windowMs, written: 0 };
			this._rates.set(key, rate);
		}
		if (now - rate.windowStart >= windowMs) {
			rate.windowStart = now;
			rate.written = 0;
		}
		if (rate.written >= limit) {
			rate.skipped++;
			return false;
		}
		rate.written++;
		if (rate.skipped > 0) {
			span.attributes[SpanAttribute.SkippedBefore] = rate.skipped;
			rate.skipped = 0;
		}
		return true;
	}

	private _sweepRates(now: number): void {
		this._ratesSweptAt = now;
		for (const [key, rate] of this._rates) if (now - rate.windowStart >= rate.windowMs) this._rates.delete(key);
	}

	private _pushRecent(span: sdk.ReadableSpan): void {
		this._recent.push(span);
		if (this._recent.length > RECENT_BUFFER_CAPACITY) this._recent.shift();
	}
}
