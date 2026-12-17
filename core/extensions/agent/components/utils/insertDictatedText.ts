export const insertDictatedText = (
	value: string,
	text: string,
	selectionStart: number,
	selectionEnd: number,
): { value: string; cursor: number } => {
	const before = value.slice(0, selectionStart);
	const after = value.slice(selectionEnd);
	const leading = before && !/\s$/.test(before) ? " " : "";
	const trailing = after && !/^\s/.test(after) ? " " : "";
	return {
		value: `${before}${leading}${text}${trailing}${after}`,
		cursor: before.length + leading.length + text.length,
	};
};
