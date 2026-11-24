import { Buffer } from "node:buffer";

const POSIX_CLASSES: Record<string, (ch: string) => boolean> = {
	alnum: (ch) => /[0-9A-Za-z]/.test(ch),
	alpha: (ch) => /[A-Za-z]/.test(ch),
	blank: (ch) => ch === " " || ch === "\t",
	cntrl: (ch) => {
		const code = ch.charCodeAt(0);
		return code <= 0x1f || code === 0x7f;
	},
	digit: (ch) => ch >= "0" && ch <= "9",
	graph: (ch) => {
		const code = ch.charCodeAt(0);
		return code >= 0x21 && code <= 0x7e;
	},
	lower: (ch) => ch >= "a" && ch <= "z",
	print: (ch) => {
		const code = ch.charCodeAt(0);
		return code >= 0x20 && code <= 0x7e;
	},
	punct: (ch) => {
		const code = ch.charCodeAt(0);
		return (
			(code >= 0x21 && code <= 0x2f) ||
			(code >= 0x3a && code <= 0x40) ||
			(code >= 0x5b && code <= 0x60) ||
			(code >= 0x7b && code <= 0x7e)
		);
	},
	space: (ch) => /[ \t\n\v\f\r]/.test(ch),
	upper: (ch) => ch >= "A" && ch <= "Z",
	xdigit: (ch) => /[0-9A-Fa-f]/.test(ch),
};

const matchCharClass = (pattern: string, start: number, ch: string): { matched: boolean; next: number } | null => {
	let i = start + 1;
	if (i >= pattern.length) return null;

	const negated = pattern[i] === "!" || pattern[i] === "^";
	if (negated) i++;

	let hit = false;
	let first = true;

	while (i < pattern.length) {
		if (!first && pattern[i] === "]") {
			return { matched: negated ? !hit : hit, next: i + 1 };
		}
		first = false;

		if (pattern.startsWith("[:", i)) {
			const end = pattern.indexOf("]", i + 2);
			if (end === -1) return null;
			if (end > i + 2 && pattern[end - 1] === ":") {
				const name = pattern.slice(i + 2, end - 1);
				if (!Object.hasOwn(POSIX_CLASSES, name)) return null;
				if (POSIX_CLASSES[name](ch)) hit = true;
				i = end + 1;
				continue;
			}
		}

		let low = pattern[i++];
		if (low === "\\") {
			if (i >= pattern.length) return null;
			low = pattern[i++];
		}

		if (pattern[i] === "-" && i + 1 < pattern.length && pattern[i + 1] !== "]") {
			i++;
			let high = pattern[i++];
			if (high === "\\") {
				if (i >= pattern.length) return null;
				high = pattern[i++];
			}
			if (ch === low || (ch >= low && ch <= high)) hit = true;
			continue;
		}

		if (ch === low) hit = true;
	}

	return null;
};

// libgit2 matches UTF-8 bytes. Latin-1 gives the matcher one string unit per byte.
const asBytes = (value: string): string => Buffer.from(value, "utf8").toString("latin1");

// Reference globs let `*` and `?` cross `/`.
const wildmatch = (pattern: string, text: string): boolean => {
	let p = 0;
	let t = 0;
	let starP = -1;
	let starT = -1;

	while (t < text.length) {
		const ch = pattern[p];
		if (ch === "*") {
			while (pattern[p] === "*") p++;
			starP = p;
			starT = t;
			continue;
		}
		if (ch === "?") {
			p++;
			t++;
			continue;
		}
		if (ch === "[") {
			const res = matchCharClass(pattern, p, text[t]);
			if (!res) return false;
			if (res.matched) {
				p = res.next;
				t++;
				continue;
			}
		} else if (ch === "\\") {
			if (p + 1 < pattern.length && pattern[p + 1] === text[t]) {
				p += 2;
				t++;
				continue;
			}
		} else if (ch === text[t]) {
			p++;
			t++;
			continue;
		}

		if (starP === -1) return false;
		p = starP;
		t = ++starT;
	}

	while (pattern[p] === "*") p++;
	return p === pattern.length;
};

const matchesVersionBranch = (branch: string, patterns: readonly string[]): boolean => {
	if (branch.includes("\0")) return false;
	const localRef = asBytes(`refs/heads/${branch}`);
	const remoteRef = asBytes(`refs/remotes/origin/${branch}`);
	return patterns.some((pattern) => {
		if (pattern.includes("\0")) return false;
		const refGlob = asBytes(pattern.startsWith("refs/") ? pattern : `**/${pattern}`);
		return wildmatch(refGlob, localRef) || wildmatch(refGlob, remoteRef);
	});
};

export default matchesVersionBranch;
