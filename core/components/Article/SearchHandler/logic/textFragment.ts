export interface TextFragmentQuery {
	start: string;
	end?: string;
	prefix?: string;
	suffix?: string;
}

export interface TextMatch {
	start: number;
	end: number;
}

const CONTEXT_SCAN = 64;

// `-`, `,` and `&` part the terms and the directives, so inside a term they are percent-encoded too.
const encodeTerm = (term: string) => encodeURIComponent(term).replace(/-/g, "%2D");

export const buildTextDirective = ({ start, prefix, suffix }: TextFragmentQuery): string => {
	const before = prefix?.trim() ? `${encodeTerm(prefix)}-,` : "";
	const after = suffix?.trim() ? `,-${encodeTerm(suffix)}` : "";
	return `text=${before}${encodeTerm(start)}${after}`;
};

export const parseTextDirective = (textParam: string): TextFragmentQuery | null => {
	const terms = textParam.split(",");
	const prefix = terms.length > 1 && terms[0].endsWith("-") ? terms.shift().slice(0, -1) : undefined;
	const suffix = terms.length > 1 && terms[terms.length - 1].startsWith("-") ? terms.pop().slice(1) : undefined;
	if (terms.length > 2) return null;

	try {
		const [start, end] = terms.map(decodeURIComponent);
		if (!start) return null;
		return {
			start,
			end: end || undefined,
			prefix: prefix && decodeURIComponent(prefix),
			suffix: suffix && decodeURIComponent(suffix),
		};
	} catch {
		return null;
	}
};

const findAll = (text: string, needle: string): number[] => {
	const starts: number[] = [];
	for (let at = text.indexOf(needle); at !== -1; at = text.indexOf(needle, at + 1)) starts.push(at);
	return starts;
};

// `İ` becomes two letters in lower case, which would shift every index found in the folded text.
const foldCase = (value: string) => {
	const lower = value.toLowerCase();
	if (lower.length === value.length) return lower;
	let folded = "";
	for (const char of value) {
		const lowerChar = char.toLowerCase();
		folded += lowerChar.length === char.length ? lowerChar : char;
	}
	return folded;
};

const findMatches = (text: string, query: TextFragmentQuery): TextMatch[] => {
	const haystack = foldCase(text);
	const endTerm = query.end && foldCase(query.end);
	const matches: TextMatch[] = [];
	let endAt = -2;
	for (const start of findAll(haystack, foldCase(query.start))) {
		let end = start + query.start.length;
		if (endTerm) {
			if (endAt !== -1 && endAt < end) endAt = haystack.indexOf(endTerm, end);
			if (endAt !== -1) end = endAt + endTerm.length;
		}
		matches.push({ start, end });
	}
	return matches;
};

const hasContext = (text: string, { start, end }: TextMatch, { prefix, suffix }: TextFragmentQuery) => {
	const prefixTerm = prefix?.trim();
	const suffixTerm = suffix?.trim();
	const before = text.slice(Math.max(0, start - (prefixTerm?.length ?? 0) - CONTEXT_SCAN), start).trimEnd();
	const after = text.slice(end, end + (suffixTerm?.length ?? 0) + CONTEXT_SCAN).trimStart();
	return (
		(!prefixTerm || foldCase(before).endsWith(foldCase(prefixTerm))) &&
		(!suffixTerm || foldCase(after).startsWith(foldCase(suffixTerm)))
	);
};

export const findTextMatch = (text: string, query: TextFragmentQuery): TextMatch | null => {
	const matches = findMatches(text, query);
	const hasSurroundings = !!(query.prefix?.trim() || query.suffix?.trim());
	const inContext = hasSurroundings ? matches.filter((match) => hasContext(text, match, query)) : [];
	return inContext.length === 1 ? inContext[0] : (matches[0] ?? null);
};
