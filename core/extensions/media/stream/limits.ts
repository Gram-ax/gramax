// Only the hop the outermost trusted proxy appended counts: what a client wrote in `X-Forwarded-For` is never trusted.
export const clientAddress = (
	forwardedFor: string | null | undefined,
	peer: string | null | undefined,
	trustedProxyHops: number,
): string | null => {
	if (!(trustedProxyHops > 0)) return peer || null;
	return forwardedFor?.split(",").at(-trustedProxyHops)?.trim() || peer || null;
};

export class StreamLimit {
	private readonly _open = new Map<string, number>();

	constructor(private readonly _limit: number) {}

	take(key: string): (() => void) | null {
		const open = this._open.get(key) ?? 0;
		if (open >= this._limit) return null;
		this._open.set(key, open + 1);

		let released = false;
		return () => {
			if (released) return;
			released = true;
			const left = (this._open.get(key) ?? 1) - 1;
			if (left > 0) this._open.set(key, left);
			else this._open.delete(key);
		};
	}
}
