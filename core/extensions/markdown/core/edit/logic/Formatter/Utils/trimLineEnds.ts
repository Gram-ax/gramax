const FENCE_OPEN = /^[ \t]*(```+|~~~+)/;
const FENCE_CLOSE = /^[ \t]*(```+|~~~+)[ \t]*$/;
const TRAILING = /[ \t]+$/;
const BLANK = /^[ \t]*$/;
const EMPTY_ITEM = /^[ \t]*([*+-]|\d+[.)])[ \t]+$/;

/**
 * Two kinds of trailing whitespace stay. Inside a fence it is the author's: two spaces are a hard
 * break a code sample may demonstrate. After an empty list marker it makes the marker: in the legacy
 * `{% table %}` a cell is an item, and without the space empty cells merge into the one before.
 */
const trimLineEnds = (markdown: string): string => {
	let fence: string = null;

	return markdown
		.split("\n")
		.map((line) => {
			if (fence) {
				const close = FENCE_CLOSE.exec(line)?.[1];
				const closes = close?.[0] === fence[0] && close.length >= fence.length;
				if (closes) fence = null;
				else if (!BLANK.test(line)) return line;
			} else {
				fence = FENCE_OPEN.exec(line)?.[1] ?? null;
			}

			return EMPTY_ITEM.test(line) ? line : line.replace(TRAILING, "");
		})
		.join("\n");
};

export default trimLineEnds;
