export type RequestedRange = { kind: "from"; start: number; end?: number } | { kind: "suffix"; length: number };

export interface ByteSpan {
	start: number;
	end: number;
}

const SINGLE_RANGE = /^bytes=(\d*)-(\d*)$/;

export const FROM_START: RequestedRange = { kind: "from", start: 0 };

// RFC 9110 has a server ignore a `Range` it cannot parse or does not serve, as several ranges: `null` stands for it.
export const parseRangeHeader = (value: string | null | undefined): RequestedRange | null => {
	const match = SINGLE_RANGE.exec(value?.trim() ?? "");
	if (!match) return null;
	const [, first, last] = match;
	if (!first) return last ? { kind: "suffix", length: Number(last) } : null;

	const start = Number(first);
	if (!last) return { kind: "from", start };
	const end = Number(last);
	return end >= start ? { kind: "from", start, end } : null;
};

export const resolveRange = (range: RequestedRange, size: number): ByteSpan | null => {
	if (size === 0) return null;
	if (range.kind === "suffix")
		return range.length > 0 ? { start: Math.max(0, size - range.length), end: size - 1 } : null;
	if (range.start >= size) return null;
	return { start: range.start, end: Math.min(range.end ?? size - 1, size - 1) };
};

export const windowOf = ({ start, end }: ByteSpan, windowBytes: number): ByteSpan => ({
	start,
	end: Math.min(end, start + windowBytes - 1),
});

export const contentRange = ({ start, end }: ByteSpan, size: number): string => `bytes ${start}-${end}/${size}`;

export const unsatisfiedRange = (size: number): string => `bytes */${size}`;
