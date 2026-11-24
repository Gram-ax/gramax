export interface OdometerChar {
	key: string;
	char: string;
	digit: number | null;
}

/** Keys count from the right, so units stay on the units reel when the number gains or loses a digit. */
export const toOdometerChars = (value: string): OdometerChar[] => {
	const chars = Array.from(value);

	return chars.map((char, index) => {
		const position = chars.length - index;
		const digit = /[0-9]/.test(char) ? Number(char) : null;
		return { key: digit === null ? `${position}:${char}` : `${position}:digit`, char, digit };
	});
};
