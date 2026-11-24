import { GRAMAX_EDITOR_URL } from "@app/config/const";

const parse = (value: string): URL | null => {
	try {
		return new URL(value);
	} catch {
		return null;
	}
};

/** The frame runs with `allow-same-origin`: a page of our own origin would not be sandboxed at all. */
const isOwnOrigin = ({ origin }: URL) =>
	[GRAMAX_EDITOR_URL, typeof location === "undefined" ? null : location.origin].some(
		(own) => own && parse(own)?.origin === origin,
	);

export const isEmbeddableAddress = (address: string): boolean => {
	const url = parse(address);
	return url?.protocol === "https:" && !isOwnOrigin(url);
};
