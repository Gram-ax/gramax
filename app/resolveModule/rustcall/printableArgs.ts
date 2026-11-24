const printable = (key: string, value: unknown) => {
	if (ArrayBuffer.isView(value) || value instanceof ArrayBuffer) return `<binary ${value.byteLength} bytes>`;
	if (key === "content" && typeof value === "string") return `<text ${value.length} chars>`;
	return value;
};

/** Content prints as its size: a large file is past what one JSON string holds, an article's text has no place in an error. */
export const printableArgs = (args: object): string =>
	JSON.stringify(
		Object.fromEntries(Object.entries(args).map(([key, value]) => [key, printable(key, value)])),
		null,
		4,
	);
