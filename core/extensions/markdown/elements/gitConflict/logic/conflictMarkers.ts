export const OPEN_MARKER = "<<<<<<<";
export const BASE_MARKER = "|||||||";
export const MID_MARKER = "=======";
export const CLOSE_MARKER = ">>>>>>>";

type MarkerKind = "open" | "base" | "mid" | "close";

const LABELLED: readonly { kind: MarkerKind; marker: string; prefix: string }[] = [
	{ kind: "open", marker: OPEN_MARKER, prefix: `${OPEN_MARKER} ` },
	{ kind: "base", marker: BASE_MARKER, prefix: `${BASE_MARKER} ` },
	{ kind: "close", marker: CLOSE_MARKER, prefix: `${CLOSE_MARKER} ` },
];

/** `<`, `|`, `=`, `>` — the only characters a marker can start with. */
const MARKER_HEADS = new Set([60, 124, 61, 62]);

const withoutCr = (line: string) => (line.endsWith("\r") ? line.slice(0, -1) : line);

/**
 * Git writes a marker as a whole line of its own: seven characters, and a label on all but
 * `=======`. Matching one inside a line would cut a side at a setext underline or at prose that
 * merely ends in `=======`, and the side's remainder would then be written out as the other side's.
 *
 * Called on the first line of every block the tokenizer starts, so the line that is not a marker —
 * which is nearly all of them — costs one character comparison and allocates nothing.
 */
export const conflictMarker = (line: string): { kind: MarkerKind; label: string } | null => {
	if (!MARKER_HEADS.has(line.charCodeAt(0))) return null;

	const text = withoutCr(line);
	if (text === MID_MARKER) return { kind: "mid", label: "" };
	for (const { kind, marker, prefix } of LABELLED) {
		if (text === marker) return { kind, label: "" };
		if (text.startsWith(prefix)) return { kind, label: text.slice(prefix.length) };
	}
	return null;
};

export interface ConflictRegion {
	/** Offset of the first character of the `<<<<<<<` line. */
	start: number;
	/** Offset just past the `>>>>>>>` line, before its newline. */
	end: number;
	topLabel: string;
	topLines: string[];
	baseLines?: string[];
	baseLabel?: string;
	bottomLines: string[];
	bottomLabel: string;
}

/** A side as text: the lines it holds, with the carriage return of a CRLF file off the last one. */
export const sideText = (lines: string[]): string => {
	const joined = lines.join("\n");
	return withoutCr(joined);
};

/** A side as it goes back into the file: every line keeps its own ending, and no lines write nothing. */
export const sideBytes = (lines: string[]): string => (lines.length ? `${lines.join("\n")}\n` : "");

export const scanConflictRegions = (content: string): ConflictRegion[] => {
	const regions: ConflictRegion[] = [];
	let start: number | null = null;
	let topLabel = "";
	let topLines: string[] = [];
	let baseLines: string[] | null = null;
	let baseLabel: string | undefined;
	let bottomLines: string[] | null = null;
	let offset = 0;

	for (const line of content.split("\n")) {
		const lineStart = offset;
		offset += line.length + 1;
		const marker = conflictMarker(line);

		if (start === null) {
			if (marker?.kind === "open") {
				start = lineStart;
				topLabel = marker.label;
				topLines = [];
				baseLines = null;
				baseLabel = undefined;
				bottomLines = null;
			}
			continue;
		}

		if (marker?.kind === "base") {
			baseLines = [];
			baseLabel = marker.label;
			continue;
		}
		if (marker?.kind === "mid") {
			bottomLines = [];
			continue;
		}
		if (marker?.kind === "close") {
			if (bottomLines)
				regions.push({
					bottomLabel: marker.label,
					bottomLines,
					end: lineStart + line.length,
					start,
					topLabel,
					topLines,
					...(baseLines === null ? {} : { baseLabel, baseLines }),
				});
			start = null;
			continue;
		}

		(bottomLines ?? baseLines ?? topLines).push(line);
	}

	return regions;
};

/** Every region replaced by the lines `choose` returns, each keeping the ending it had in the file. */
export const replaceConflictRegions = (content: string, choose: (region: ConflictRegion) => string[]): string => {
	let replaced = "";
	let cursor = 0;

	for (const region of scanConflictRegions(content)) {
		replaced += content.slice(cursor, region.start) + sideBytes(choose(region));
		cursor = content.startsWith("\n", region.end) ? region.end + 1 : region.end;
	}

	return replaced + content.slice(cursor);
};
