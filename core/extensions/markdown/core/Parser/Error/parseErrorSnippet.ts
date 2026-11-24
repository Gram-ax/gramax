/** How many lines of context to show on each side of the one that failed. */
const RADIUS = 2;

/** A line of the file as it will be shown: its number, and what is on it. */
export type SourceLine = { number: number; text: string };

/**
 * The lines around a failure, numbered as they are in the file.
 *
 * @param body the article body, which is what the parser counted lines in
 * @param line 1-based line within `body`
 * @param bodyStartLine 1-based line of the file where `body` begins
 */
const parseErrorSnippet = (body: string, line: number, bodyStartLine: number): SourceLine[] => {
	const lines = body.split("\n");
	const from = Math.max(1, line - RADIUS);
	const to = Math.min(lines.length, line + RADIUS);

	return lines.slice(from - 1, to).map((text, index) => ({ number: from + index + bodyStartLine - 1, text }));
};

export default parseErrorSnippet;
