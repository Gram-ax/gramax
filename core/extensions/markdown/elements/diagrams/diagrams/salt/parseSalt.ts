export type SaltCell = string | SaltBlock;

export interface SaltBlock {
	/** Brace modifiers: `+ # ! -` lines, `/` tabs, `*` menu, `T` tree, `S` scroll area. */
	mods: string;
	/** `{^"Свойства"` — a group box with this caption. */
	title?: string;
	rows: SaltCell[][];
}

const MAX_DEPTH = 32;
/**
 * Modifiers and group captions. Every alternative starts with its own character, so the run is read without going
 * back; what may follow it is checked in code.
 */
const MODS = /(?:SI?|[+#!\-T*/]|\^"[^"\n]*")*/y;
/** Modifiers end the word: `{+x` is the text `+x`. A second caption is not a modifier either and stays text. */
const isModifiers = (run: string, next: string | undefined): boolean =>
	(next === undefined || /[\s}]/.test(next)) && (run.match(/\^"/g)?.length ?? 0) <= 1;
const CLOSING: Record<string, string> = { '"': '"', "[": "]", "<": ">" };
/** `a < b` is text; `<b>`, `</b>`, `<&pencil>`, `<color:red>` open a literal that `|` and `{` cannot split. */
const isLiteralStart = (char: string, next: string): boolean =>
	char === "<" ? /[a-z/&]/i.test(next ?? "") : CLOSING[char] !== undefined;
const SKIPPED_LINE = /^[ \t]*(?:@startsalt\b|@endsalt\b|skinparam\b|').*$/gim;

/** Salt source -> blocks of rows of cells. Never throws: what it cannot read stays text in a cell. */
const parseSalt = (source: string): SaltBlock => {
	const s = (source ?? "").replace(/\r\n?/g, "\n").replace(SKIPPED_LINE, "");
	let i = 0;
	const nextClose: Record<string, number> = {};
	let lineEnd = s.indexOf("\n");

	const nextLine = () => {
		lineEnd = s.indexOf("\n", i + 1);
	};

	/**
	 * Where `close` next appears on this line, or -1. The next occurrence in the whole text is kept and searched for
	 * again only once reading has passed it, so the searches never overlap and unclosed brackets stay linear.
	 */
	const closeOnLine = (close: string): number => {
		const known = nextClose[close];
		const next = known === undefined || (known !== -1 && known <= i) ? s.indexOf(close, i + 1) : known;
		nextClose[close] = next;
		return next !== -1 && (lineEnd === -1 || next < lineEnd) ? next : -1;
	};

	const block = (depth: number, braced: boolean): SaltBlock => {
		let mods = "";
		if (braced) {
			MODS.lastIndex = i;
			const run = MODS.exec(s)?.[0] ?? "";
			if (isModifiers(run, s[i + run.length])) mods = run;
			i += mods.length;
		}
		const node: SaltBlock = { mods: mods.replace(/\^"[^"]*"/, "^"), rows: [] };
		const title = /\^"([^"]*)"/.exec(mods)?.[1];
		if (title !== undefined) node.title = title;

		let row: SaltCell[] = [];
		let cell: SaltCell = "";
		const endCell = () => {
			if (typeof cell === "string") cell = cell.trim();
			if (cell !== "" || row.length) row.push(cell);
			cell = "";
		};
		const endRow = () => {
			endCell();
			if (row.length) node.rows.push(row);
			row = [];
		};
		const addText = (text: string) => {
			if (typeof cell !== "string") {
				// Spaces between a block and the next `|` are not a cell of their own.
				if (!text.trim()) return;
				endCell();
			}
			cell = `${cell}${text}`;
		};

		while (i < s.length) {
			const c = s[i];
			if (c === "}" && braced) {
				i++;
				break;
			}
			if (c === "{" && depth < MAX_DEPTH) {
				if (typeof cell !== "string" || cell.trim() !== "") endCell();
				i++;
				cell = block(depth + 1, true);
				continue;
			}
			if (c === "|") {
				endCell();
				i++;
				continue;
			}
			if (c === "\n") {
				endRow();
				nextLine();
				i++;
				continue;
			}
			const close = isLiteralStart(c, s[i + 1]) ? closeOnLine(CLOSING[c]) : -1;
			const literal = close === -1 ? c : s.slice(i, close + 1);
			addText(literal);
			i += literal.length;
		}
		endRow();
		return node;
	};

	const root = block(0, false);
	const [only] = root.rows;
	return root.rows.length === 1 && only.length === 1 && typeof only[0] !== "string" ? only[0] : root;
};

export default parseSalt;
