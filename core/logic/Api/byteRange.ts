import type { MediaObjectFile } from "@ext/media/stream";
import {
	type ByteSpan,
	contentRange,
	FROM_START,
	parseRangeHeader,
	resolveRange,
	unsatisfiedRange,
	windowOf,
} from "@ext/media/stream/range";

/** `attachment` names the file a browser saves it as, instead of showing it. */
export type ByteRangeBody = { mime: string; attachment?: string } & (
	| { path: string }
	| { content: Uint8Array }
	| { file: MediaObjectFile }
);

/** The file is there but cannot be served yet: asked again past `retryAfterSeconds`, it may be. */
export type ByteRangeBusy = { retryAfterSeconds: number };

// RFC 5987 leaves `'()*` out of the characters a value may carry bare; `encodeURIComponent` does not encode them.
const rfc5987 = (value: string) =>
	encodeURIComponent(value).replace(/['()*]/g, (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`);

export const attachmentHeaders = ({ attachment }: ByteRangeBody): Record<string, string> =>
	attachment ? { "Content-Disposition": `attachment; filename*=UTF-8''${rfc5987(attachment)}` } : {};

export const busyHeaders = ({ retryAfterSeconds }: ByteRangeBusy) => ({ "Retry-After": String(retryAfterSeconds) });

export interface ByteRangeAnswer {
	status: 200 | 206 | 416;
	headers: Record<string, string>;
	span: ByteSpan | null;
}

/** With `windowBytes`, an answer is that many bytes at most, and an ignored `Range` is served as `bytes=0-`. */
export const answerByteRange = (
	mime: string,
	rangeHeader: string | null | undefined,
	size: number,
	windowBytes?: number,
): ByteRangeAnswer => {
	const headers = { "Content-Type": mime, "X-Content-Type-Options": "nosniff", "Accept-Ranges": "bytes" };
	const range = parseRangeHeader(rangeHeader) ?? (windowBytes ? FROM_START : null);
	if (!range) {
		const whole = size ? { start: 0, end: size - 1 } : null;
		return { status: 200, headers: { ...headers, "Content-Length": String(size) }, span: whole };
	}

	const asked = resolveRange(range, size);
	if (!asked) return { status: 416, headers: { ...headers, "Content-Range": unsatisfiedRange(size) }, span: null };
	const span = windowBytes ? windowOf(asked, windowBytes) : asked;
	return {
		status: 206,
		headers: {
			...headers,
			"Content-Range": contentRange(span, size),
			"Content-Length": String(span.end - span.start + 1),
		},
		span,
	};
};
