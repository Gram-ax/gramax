import { reportDiagramError } from "@ext/markdown/elements/diagrams/logic/diagramErrors";

/**
 * A screen of the flow: a Salt mockup, maybe named. `via` is the label of the arrow that leads to it; `cut` -- no arrow
 * leads to it, the flow stopped before it.
 */
export interface FlowScreen {
	kind: "screen";
	id: string;
	salt: string;
	title?: string;
	via?: string;
	cut?: boolean;
	notes?: FlowNote[];
}

/** `note right: …` beside a screen or a step: what the picture alone does not say. */
export interface FlowNote {
	side: "left" | "right";
	text: string;
}

/** A step written as plain text: `:Пользователь нажимает «Экспорт»;`. */
export interface FlowStep {
	kind: "step";
	id: string;
	text: string;
	via?: string;
	cut?: boolean;
	notes?: FlowNote[];
}

/** Ways that go side by side. An arm that `ends` stops there and does not meet the others again. */
export interface FlowBranch {
	kind: "branch";
	question?: string;
	via?: string;
	cut?: boolean;
	arms: FlowArm[];
}

/** `label` -- on the way into the arm; `out` -- on its way to where the arms meet again. */
export interface FlowArm {
	label?: string;
	items: FlowItem[];
	ends: boolean;
	out?: string;
}

export type FlowNode = FlowScreen | FlowStep;
export type FlowItem = FlowNode | FlowBranch;

/** An arrow the column cannot show: back to an earlier screen, or across to one drawn elsewhere. */
export interface FlowLink {
	from: string;
	to: string;
	label?: string;
}

/** Screens top down: one column, branches side by side, links drawn beside them. */
export interface SaltFlow {
	title?: string;
	items: FlowItem[];
	links: FlowLink[];
}

const MAX_NODES = 200;
const MAX_DEPTH = 32;
/** Longer diagrams stay PlantUML's: the flow is read on every parse of the article. */
const MAX_LENGTH = 200_000;

/** Lines PlantUML reads as settings, not as the flow: they change nothing in our drawing. */
const SETTING =
	/^(?:@start\w*\b.*|@end\w*\b.*|title\b.*|skinparam\b.*|(?:left to right|top to bottom) direction|!.*|hide\b.*|show\b.*|scale\b.*|caption\b.*|header\b.*|footer\b.*|footbox\b.*|allowmixing|autonumber\b.*|'.*)$/i;
const BLOCKS: [RegExp, RegExp][] = [
	[/^title$/i, /^end\s*title$/i],
	[/^legend\b.*$/i, /^end\s*legend$/i],
	[/^header$/i, /^end\s*header$/i],
	[/^footer$/i, /^end\s*footer$/i],
	[/^skinparam\b[^{]*\{$/i, /^\}$/],
];

/** What the settings of a diagram say about our drawing: its title. */
interface Settings {
	title?: string;
}

/**
 * The last line of the setting that starts at line `k`, or -1 when it is not a setting. Asked only where a statement
 * may start, never inside a screen: there `Title | "…"` is a row of the mockup.
 */
const settingEnd = (lines: string[], k: number, settings: Settings): number => {
	const line = lines[k].trim();
	const block = BLOCKS.find(([open]) => open.test(line));
	if (block) {
		let end = k + 1;
		while (end < lines.length && !block[1].test(lines[end].trim())) end++;
		if (block === BLOCKS[0])
			settings.title ??= lines
				.slice(k + 1, end)
				.map((text) => text.trim())
				.filter(Boolean)
				.join(" ");
		return Math.min(end, lines.length - 1);
	}
	const title = /^title\s+(.+)$/i.exec(line)?.[1];
	if (title) settings.title ??= title;
	return SETTING.test(line) ? k : -1;
};

/** `/' … '/` comments go, found with `indexOf`: a regular expression would rescan an unclosed one from every start. */
const dropBlockComments = (text: string): string => {
	let out = "";
	let at = 0;
	for (;;) {
		const open = text.indexOf("/'", at);
		if (open === -1) return out + text.slice(at);
		const close = text.indexOf("'/", open + 2);
		out += text.slice(at, open);
		if (close === -1) return out;
		at = close + 2;
	}
};

/** Common indent off every line, so a screen written inside an `if` reads as the same Salt. */
const dedent = (text: string): string => {
	const lines = text.split("\n");
	let common = Number.POSITIVE_INFINITY;
	for (const line of lines) if (line.trim()) common = Math.min(common, /^[ \t]*/.exec(line)[0].length);
	if (common === Number.POSITIVE_INFINITY) return "";
	return lines
		.map((line) => line.slice(common))
		.join("\n")
		.trim();
};

/** One line of label: `\n`, PlantUML's line break, is a space here -- a long label wraps by itself. */
const clean = (text: string | undefined): string | undefined => {
	const trimmed = text?.replace(/\\n/g, " ").replace(/\s+/g, " ").trim();
	return trimmed ? trimmed : undefined;
};

const words = (...parts: (string | undefined)[]): string | undefined => clean(parts.filter(Boolean).join(" · "));

/**
 * The text of a box: `{{ salt … }}` is a screen, and what stands before `{{` names it -- PlantUML itself rejects that
 * name, agents write it anyway. Other `{{ … }}` (a nested diagram of another kind) is not ours: undefined.
 */
const nodeOf = (text: string, id: string): FlowNode | undefined => {
	const open = text.indexOf("{{");
	if (open === -1) {
		const step = text
			.split("\n")
			.map((line) => line.trim())
			.filter(Boolean)
			.join("\n");
		return step ? { kind: "step", id, text: step } : undefined;
	}
	const close = text.lastIndexOf("}}");
	if (close < open || text.slice(close + 2).trim()) return undefined;
	const inner = text.slice(open + 2, close).trimStart();
	if (!/^salt\b/i.test(inner)) return undefined;
	const salt = dedent(inner.replace(/^salt\b/i, ""));
	if (!salt) return undefined;
	return { kind: "screen", id, salt, title: clean(text.slice(0, open)) };
};

const hasScreen = (items: FlowItem[]): boolean =>
	items.some((item) =>
		item.kind === "branch" ? item.arms.some((arm) => hasScreen(arm.items)) : item.kind === "screen",
	);

/** The nodes an arrow leaving these items starts from: the last node, or the last nodes of the arms that go on. */
const lastNodes = (items: FlowItem[]): FlowNode[] => {
	const last = items.at(-1);
	if (!last) return [];
	if (last.kind !== "branch") return [last];
	return last.arms.filter((arm) => !arm.ends).flatMap((arm) => lastNodes(arm.items));
};

interface Clause {
	word: string;
	text?: string;
}

const WORD = /[a-z]+/iy;

/**
 * `(a) is (b) then (c)` -> the words and the bracketed texts after them: `["", a]`, `[is, b]`, `[then, c]`. Brackets
 * nest, `(Загрузка (сеть)?)` is one text. Read in one pass; null on anything else.
 */
const clausesOf = (text: string): Clause[] | null => {
	const clauses: Clause[] = [];
	let word = "";
	let i = 0;
	while (i < text.length) {
		const char = text[i];
		if (char === " " || char === "\t") {
			i++;
			continue;
		}
		if (char === "(") {
			const start = i + 1;
			let depth = 0;
			for (; i < text.length; i++) {
				if (text[i] === "(") depth++;
				else if (text[i] === ")" && --depth === 0) break;
			}
			if (depth !== 0) return null;
			clauses.push({ word, text: text.slice(start, i) });
			word = "";
			i++;
			continue;
		}
		WORD.lastIndex = i;
		const found = WORD.exec(text);
		if (!found) return null;
		if (word) clauses.push({ word });
		word = found[0].toLowerCase();
		i += found[0].length;
	}
	if (word) clauses.push({ word });
	return clauses;
};

/** A statement `keyword (…) word (…) …`: the clauses after the keyword, only those `allowed`, in that order. */
const statement = (line: string, keyword: RegExp, allowed: string[]): Map<string, string | undefined> | null => {
	const head = keyword.exec(line);
	if (!head) return null;
	const clauses = clausesOf(line.slice(head[0].length).replace(/;\s*$/, ""));
	if (!clauses) return null;
	const found = new Map<string, string | undefined>();
	let from = 0;
	for (const clause of clauses) {
		const at = allowed.indexOf(clause.word, from);
		if (at === -1) return null;
		found.set(clause.word, clause.text);
		from = at + 1;
	}
	return found;
};

const STOP = /^(?:stop|end|kill|detach)$/i;
const ARROW_LABEL = /^-+(?:\[[^\]\n]*\]-*)?>/;
const COLOR = /^#[\w#]+:/;
const END_IF = /^end\s*if$/i;
const END_SWITCH = /^end\s*switch$/i;
/** The shapes PlantUML ends an activity with: `;` mostly, SDL `| < > / \ ] }`. */
const ENDINGS = new Set([";", "|", "<", ">", "/", "\\", "]", "}"]);

/**
 * The line without what ends an activity -- its ending and a stereotype after it -- or null if it does not end one. A
 * screen ends with `}};`, or with `;` alone on the line after its `}}`.
 */
const activityEnd = (line: string, screen: boolean, before?: string): string | null => {
	let text = line.trimEnd();
	if (text.endsWith(">>")) {
		const open = text.lastIndexOf("<<");
		if (open !== -1) text = text.slice(0, open).trimEnd();
	}
	if (screen && text.trim() === ";" && before?.trimEnd().endsWith("}}")) return "";
	if (screen) return text.endsWith("}};") ? text.slice(0, -1) : null;
	return ENDINGS.has(text.at(-1)) ? text.slice(0, -1) : null;
};

const NOTE = /^(?:floating\s+)?note\s+(left|right|top|bottom)(?:\s+of\s+([\p{L}\p{N}_]+))?\s*(?::\s*(.*))?$/iu;

/**
 * `note right: текст`, or `note left` … `end note` over several lines; `of box` names the box. Top and bottom notes go
 * on the right. Null when line `k` is not a note; `last` -- its last line.
 */
const noteAt = (lines: string[], k: number): { note: FlowNote; of?: string; last: number } | null => {
	const head = NOTE.exec(lines[k].trim());
	if (!head) return null;
	const side = head[1].toLowerCase() === "left" ? "left" : "right";
	// `\n` in a one-line note is a line break, as PlantUML reads it.
	if (head[3] !== undefined)
		return { note: { side, text: head[3].replace(/\\n/g, "\n").trim() }, of: head[2], last: k };
	let end = k + 1;
	while (end < lines.length && !/^end\s*note$/i.test(lines[end].trim())) end++;
	if (end === lines.length) return null;
	const text = lines
		.slice(k + 1, end)
		.map((line) => line.trim())
		.join("\n")
		.trim();
	return { note: { side, text }, of: head[2], last: end };
};

const attach = (node: FlowNode | undefined, note: FlowNote): boolean => {
	if (!node || !note.text) return false;
	node.notes = [...(node.notes ?? []), note];
	return true;
};

/**
 * The activity diagram in its current syntax: `:{{ salt … }};` screens, `-> label;`, `if/elseif/else/endif`,
 * `switch/case`, `repeat … repeat while` and `while … endwhile`, `stop`. Anything else -- swimlanes, notes, `fork`,
 * `split`, partitions, arrows to labels -- is not read, and the whole diagram stays PlantUML's.
 */
const parseActivity = (lines: string[], settings: Settings): SaltFlow | null => {
	const root: FlowItem[] = [];
	const links: FlowLink[] = [];
	const branches: { branch: FlowBranch; outer: FlowItem[]; ifs: boolean }[] = [];
	const loops: { target?: string; label?: string; list: FlowItem[] }[] = [];
	let list = root;
	let via: string | undefined;
	let cut = false;
	let count = 0;
	let lastNode: FlowNode | undefined;

	/** A label written last in an arm is on its way out: to where the arms meet. */
	const closeArm = () => {
		const arm = branches.at(-1)?.branch.arms.at(-1);
		if (arm?.items === list && via) arm.out = via;
	};

	const openArm = (label?: string) => {
		closeArm();
		const arm: FlowArm = { label: clean(label), items: [], ends: false };
		branches.at(-1).branch.arms.push(arm);
		list = arm.items;
		via = undefined;
		cut = false;
	};

	const add = (item: FlowItem) => {
		if (via !== undefined) item.via = via;
		if (cut) item.cut = true;
		via = undefined;
		cut = false;
		list.push(item);
		if (item.kind === "branch") return;
		lastNode = item;
		for (const loop of loops) loop.target ??= item.id;
	};

	const closeLoop = (label?: string): boolean => {
		const loop = loops.pop();
		if (!loop) return false;
		if (!loop.target) return true;
		for (const node of lastNodes(loop.list)) links.push({ from: node.id, to: loop.target, label: clean(label) });
		return true;
	};

	for (let k = 0; k < lines.length; k++) {
		let line = lines[k].trim();
		if (!line) continue;
		const setting = settingEnd(lines, k, settings);
		if (setting !== -1) {
			k = setting;
			continue;
		}
		if (branches.length + loops.length > MAX_DEPTH) return null;

		const noted = noteAt(lines, k);
		if (noted) {
			if (noted.of || !attach(lastNode, noted.note)) return null;
			k = noted.last;
			continue;
		}

		if (/^repeat\b/i.test(line) && !/^repeat\s*while\b/i.test(line)) {
			loops.push({ list });
			line = line.replace(/^repeat\b\s*/i, "");
			if (!line) continue;
		}

		if (line.startsWith(":") || COLOR.test(line)) {
			// An activity runs to the line that ends it: `}};` after a screen, its ending after text.
			const body = [line.replace(COLOR, "").replace(/^:/, "")];
			let screen = body[0].includes("{{");
			let last = activityEnd(body[0], screen);
			while (last === null && k + 1 < lines.length) {
				body.push(lines[++k]);
				screen ||= body.at(-1).includes("{{");
				last = activityEnd(body.at(-1), screen, body.at(-2));
			}
			if (last === null) return null;
			body[body.length - 1] = last;
			const node = nodeOf(body.join("\n"), `n${count++}`);
			if (!node || count > MAX_NODES) return null;
			add(node);
			continue;
		}

		const arrow = ARROW_LABEL.exec(line);
		if (arrow) {
			via = clean(line.slice(arrow[0].length).replace(/;\s*$/, ""));
			continue;
		}

		if (/^start$/i.test(line)) continue;
		if (STOP.test(line)) {
			const arm = branches.at(-1)?.branch.arms.at(-1);
			if (arm?.items === list) arm.ends = true;
			cut = true;
			continue;
		}

		const ifs = statement(line, /^if\b/i, ["", "is", "then"]);
		const switches = statement(line, /^switch\b/i, [""]);
		if ((ifs?.has("") && ifs.has("then")) || switches?.has("")) {
			const branch: FlowBranch = { kind: "branch", question: clean((ifs ?? switches).get("")), arms: [] };
			add(branch);
			branches.push({ branch, outer: list, ifs: Boolean(ifs) });
			if (ifs) openArm(ifs.get("then") ?? ifs.get("is"));
			continue;
		}

		const elseIf = statement(line, /^else\s*if\b/i, ["", "is", "then"]);
		if (elseIf?.has("")) {
			const top = branches.at(-1);
			if (!top?.ifs) return null;
			const question = clean(elseIf.get(""));
			const label = clean(elseIf.get("then") ?? elseIf.get("is"));
			openArm(question === top.branch.question ? label : words(question, label));
			continue;
		}

		const otherwise = statement(line, /^else\b/i, [""]) ?? statement(line, /^case\b/i, [""]);
		if (otherwise) {
			if (!branches.length) return null;
			openArm(otherwise.get(""));
			continue;
		}

		if (END_IF.test(line) || END_SWITCH.test(line)) {
			closeArm();
			const closed = branches.pop();
			if (!closed) return null;
			// An `if` without `else` has a second way: past the branch.
			if (closed.ifs && closed.branch.arms.length === 1) closed.branch.arms.push({ items: [], ends: false });
			list = closed.outer;
			via = undefined;
			cut = false;
			continue;
		}

		const repeatWhile = statement(line, /^repeat\s*while\b/i, ["", "is", "not"]);
		if (repeatWhile) {
			// The question and the answer that leads back: `Нажал «Повторить»? · да`.
			if (!closeLoop(words(repeatWhile.get(""), repeatWhile.get("is")))) return null;
			continue;
		}

		const loop = statement(line, /^while\b/i, ["", "is"]);
		if (loop?.has("")) {
			loops.push({ list, label: loop.get("") });
			continue;
		}

		if (statement(line, /^end\s*while\b/i, [""])) {
			const open = loops.at(-1);
			if (!open || !closeLoop(open.label)) return null;
			continue;
		}

		return null;
	}

	if (branches.length) return null;
	return hasScreen(root) ? { items: root, links } : null;
};

interface Edge {
	from: string;
	to: string;
	label?: string;
}

/**
 * Arrows between named boxes -> the column. A depth-first walk from the start splits the arrows: one back to a box on
 * the way is a link. Where a box has several ways down, they stand side by side until the first box all of them reach
 * -- that one comes after them. An arrow the column cannot show -- to a box placed elsewhere, or to one that comes
 * after the ways meet -- becomes a link with its label, never a line to nowhere.
 */
const graphToFlow = (nodes: FlowNode[], edges: Edge[], start?: string): SaltFlow | null => {
	if (!nodes.some((node) => node.kind === "screen")) return null;
	const byId = new Map(nodes.map((node) => [node.id, node]));
	const out = new Map<string, Edge[]>(nodes.map((node) => [node.id, []]));
	const entered = new Set<string>();
	for (const edge of edges) {
		out.get(edge.from)?.push(edge);
		if (edge.from !== edge.to) entered.add(edge.to);
	}
	const first = start ?? nodes.find((node) => !entered.has(node.id))?.id ?? nodes[0].id;

	const back = new Set<Edge>();
	const state = new Map<string, "open" | "done">();
	const order: string[] = [];
	const visit = (id: string) => {
		state.set(id, "open");
		for (const edge of out.get(id)) {
			const seen = state.get(edge.to);
			if (seen === "open") back.add(edge);
			else if (!seen) visit(edge.to);
		}
		state.set(id, "done");
		order.push(id);
	};
	visit(first);
	if (state.size !== nodes.length) return null;

	const rank = new Map(order.reverse().map((id, k) => [id, k]));
	const down = (id: string) => out.get(id).filter((edge) => !back.has(edge));
	const reachMemo = new Map<string, Set<string>>();
	const reach = (id: string): Set<string> => {
		const known = reachMemo.get(id);
		if (known) return known;
		const found = new Set([id]);
		reachMemo.set(id, found);
		for (const edge of down(id)) for (const next of reach(edge.to)) found.add(next);
		return found;
	};

	const links: FlowLink[] = [...back].map(({ from, to, label }) => ({ from, to, label: clean(label) }));
	const placed = new Set<string>();
	/** Drawn later, after the ways that `stops` close have met. */
	const beyond = (id: string, stops: string[]) => stops.some((stop) => stop !== id && reach(stop).has(id));

	/** The ways down from a box, one per box they lead to: two arrows to one box are one way with both labels. */
	const waysOf = (id: string) => {
		const ways = new Map<string, string[]>();
		for (const edge of down(id)) {
			const labels = ways.get(edge.to) ?? [];
			const label = clean(edge.label);
			if (label) labels.push(label);
			ways.set(edge.to, labels);
		}
		return [...ways].map(([to, labels]) => ({ to, label: labels.join(" / ") || undefined }));
	};

	const meeting = (targets: string[], stops: string[]): string | undefined => {
		const sets = targets.map(reach);
		const shared = [...sets[0]].filter(
			(id) => sets.every((set) => set.has(id)) && !placed.has(id) && !beyond(id, stops),
		);
		return shared.sort((a, b) => rank.get(a) - rank.get(b))[0];
	};

	const build = (
		at: string,
		via: string | undefined,
		stops: string[],
		from: string | undefined,
	): { items: FlowItem[]; goesOn: boolean; out?: string } => {
		const items: FlowItem[] = [];
		const nearest = stops.at(-1);
		const elsewhere = (id: string) => id !== nearest && (placed.has(id) || stops.includes(id) || beyond(id, stops));
		let id = at;
		let label = via;
		let previous = from;
		for (;;) {
			if (id === nearest) return { items, goesOn: true, out: label };
			if (elsewhere(id)) {
				if (previous) links.push({ from: previous, to: id, label });
				return { items, goesOn: false };
			}
			placed.add(id);
			const node: FlowNode = { ...byId.get(id) };
			if (label) node.via = label;
			items.push(node);
			previous = id;
			const ways = waysOf(id).filter((way) => {
				if (!elsewhere(way.to)) return true;
				links.push({ from: id, to: way.to, label: way.label });
				return false;
			});
			if (!ways.length) return { items, goesOn: false };
			if (ways.length === 1) {
				id = ways[0].to;
				label = ways[0].label;
				continue;
			}
			const joins = meeting(
				ways.map((way) => way.to),
				stops,
			);
			const inner = joins && joins !== nearest ? [...stops, joins] : stops;
			const arms = ways.map((way) => {
				const arm = build(way.to, undefined, inner, id);
				return { label: way.label, items: arm.items, ends: !arm.goesOn, out: arm.out };
			});
			items.push({ kind: "branch", arms });
			if (!joins || joins === nearest) return { items, goesOn: arms.some((arm) => !arm.ends) };
			id = joins;
			label = undefined;
			previous = undefined;
		}
	};

	return { items: build(first, undefined, [], undefined).items, links };
};

const QUOTED = /"([^"]*)"/y;
const START = /\(\*\w*\)/y;
const ARROW = /-+(?:\[[^\]\n]*\]-*)?(?:(?:up|down|left|right|u|d|l|r)-+)?>(?:[ \t]*\[([^\]\n]*)\])?/iy;
const NAME = /[\p{L}\p{N}_]+/uy;
const AS = /as[ \t]+([\p{L}\p{N}_]+)/uy;

const sticky = (pattern: RegExp, text: string, from: number): RegExpExecArray | null => {
	pattern.lastIndex = from;
	return pattern.exec(text);
};

/** A statement that may run over several lines: until its quotes close and its braces, if `braces`, balance. */
const gather = (lines: string[], k: number, braces: boolean): { text: string; last: number } | null => {
	let quotes = 0;
	let depth = 0;
	let text = "";
	for (let at = k; at < lines.length; at++) {
		const line = lines[at];
		text = at === k ? line : `${text}\n${line}`;
		for (const char of line) {
			if (char === '"') quotes++;
			else if (braces && quotes % 2 === 0 && char === "{") depth++;
			else if (braces && quotes % 2 === 0 && char === "}") depth--;
		}
		if (depth < 0) return null;
		if (quotes % 2 === 0 && depth === 0) return { text, last: at };
	}
	return null;
};

/**
 * The activity diagram in its first syntax: `(*) --> "{{ salt … }}" as screen`, `screen -right->[label] other`,
 * `--> "…"` from the box named last. `if`, `===sync===` bars and partitions are not read.
 */
const parseLegacy = (lines: string[], settings: Settings): SaltFlow | null => {
	const nodes: FlowNode[] = [];
	const named = new Map<string, string>();
	const edges: Edge[] = [];
	let start: string | undefined;
	let last: string | undefined;

	const define = (body: string, alias?: string): string | undefined => {
		const key = alias ?? body;
		const known = named.get(key);
		if (known) return known;
		const node = nodeOf(body, `n${nodes.length}`);
		if (!node || nodes.length >= MAX_NODES) return undefined;
		nodes.push(node);
		named.set(key, node.id);
		return node.id;
	};

	for (let k = 0; k < lines.length; k++) {
		if (!lines[k].trim()) continue;
		const setting = settingEnd(lines, k, settings);
		if (setting !== -1) {
			k = setting;
			continue;
		}
		const noted = noteAt(lines, k);
		if (noted) {
			const node = nodes.find((one) => one.id === (noted.of ? named.get(noted.of) : last));
			if (!attach(node, noted.note)) return null;
			k = noted.last;
			continue;
		}
		const gathered = gather(lines, k, false);
		if (!gathered) return null;
		k = gathered.last;
		const text = gathered.text;
		let i = 0;
		const skip = () => {
			while (i < text.length && /\s/.test(text[i])) i++;
		};
		/** A box: `(*)` is START, `"…" as name`, `"…"`, or a name. */
		const box = (): string | undefined | null => {
			skip();
			if (sticky(START, text, i)) {
				i = START.lastIndex;
				return "START";
			}
			const quoted = sticky(QUOTED, text, i);
			if (quoted) {
				i = QUOTED.lastIndex;
				skip();
				const alias = sticky(AS, text, i);
				if (alias) i = AS.lastIndex;
				return define(quoted[1], alias?.[1]) ?? null;
			}
			const name = sticky(NAME, text, i);
			if (!name || /^(?:if|else|endif|partition|note)$/i.test(name[0])) return undefined;
			i = NAME.lastIndex;
			return named.get(name[0]) ?? define(name[0], name[0]) ?? null;
		};

		let from = box();
		if (from === null) return null;
		let arrows = 0;
		for (;;) {
			skip();
			const arrow = sticky(ARROW, text, i);
			if (!arrow) break;
			i = ARROW.lastIndex;
			const to = box();
			if (!to) return null;
			from ??= last;
			if (from === undefined) return null;
			if (from === "START") {
				if (to !== "START") start ??= to;
			} else if (to !== "START") edges.push({ from, to, label: arrow[1] });
			from = to;
			arrows++;
		}
		skip();
		if (i < text.length || from === undefined || (!arrows && from === "START")) return null;
		if (from !== "START") last = from;
	}

	return graphToFlow(nodes, edges, start);
};

const ELEMENT = /^(?:rectangle|card|frame|component|node|agent)\b/i;
const LINK_ARROW = /^(<)?[-.]+(?:\[[^\]\n]*\][-.]*)?(?:(?:up|down|left|right|u|d|l|r)[-.]+)?(>)?/i;
const BOX_NAME = /^[\p{L}\p{N}_]+/u;

/** `a --> b : label`, `b <-- a`, `a -right-> b`: from, to and the label, or null. */
const linkOf = (line: string): Edge | null => {
	const one = BOX_NAME.exec(line);
	if (!one) return null;
	const rest = line.slice(one[0].length).trimStart();
	const arrow = LINK_ARROW.exec(rest);
	if (!arrow || Boolean(arrow[1]) === Boolean(arrow[2])) return null;
	const tail = rest.slice(arrow[0].length).trimStart();
	const other = BOX_NAME.exec(tail);
	if (!other) return null;
	const after = tail.slice(other[0].length).trim();
	if (after && !after.startsWith(":")) return null;
	const label = after.slice(1);
	return arrow[1] ? { from: other[0], to: one[0], label } : { from: one[0], to: other[0], label };
};

/**
 * Boxes and arrows: `rectangle "Имя" as screen { salt … }` or `rectangle "{{ salt … }}" as screen`, then
 * `screen --> other : label`. A box holding anything but Salt -- other boxes, a note -- is not read.
 */
const parseBoxes = (lines: string[], settings: Settings): SaltFlow | null => {
	const nodes: FlowNode[] = [];
	const ids = new Map<string, string>();
	const edges: Edge[] = [];

	for (let k = 0; k < lines.length; k++) {
		const line = lines[k].trim();
		if (!line) continue;
		const setting = settingEnd(lines, k, settings);
		if (setting !== -1) {
			k = setting;
			continue;
		}

		const noted = noteAt(lines, k);
		if (noted) {
			const id = noted.of ? ids.get(noted.of) : nodes.at(-1)?.id;
			if (
				!attach(
					nodes.find((one) => one.id === id),
					noted.note,
				)
			)
				return null;
			k = noted.last;
			continue;
		}

		// An arrow first: a box may be named after a keyword, `Card --> Loading`.
		const link = linkOf(line);
		if (link) {
			const from = ids.get(link.from);
			const to = ids.get(link.to);
			if (!from || !to) return null;
			edges.push({ from, to, label: link.label });
			continue;
		}

		if (!ELEMENT.test(line)) return null;
		const gathered = gather(lines, k, true);
		if (!gathered) return null;
		k = gathered.last;
		const text = gathered.text.trim();
		let j = /^\w+/.exec(text)[0].length;
		const read = (pattern: RegExp) => {
			while (/\s/.test(text[j] ?? "")) j++;
			const found = sticky(pattern, text, j);
			if (found) j = pattern.lastIndex;
			return found;
		};
		const quoted = read(QUOTED);
		const name = quoted ? undefined : read(NAME);
		const alias = read(AS);
		while (/\s/.test(text[j] ?? "")) j++;
		let body = "";
		if (text[j] === "{") {
			if (!text.endsWith("}")) return null;
			body = text.slice(j + 1, -1).trim();
		} else if (j < text.length) return null;

		const key = alias?.[1] ?? name?.[0] ?? quoted?.[1];
		const title = quoted?.[1] ?? name?.[0] ?? "";
		const id = `n${nodes.length}`;
		let node: FlowNode | undefined;
		if (/^salt\b/i.test(body)) {
			const salt = dedent(body.replace(/^salt\b/i, ""));
			node = salt ? { kind: "screen", id, salt, title: alias || quoted ? clean(title) : undefined } : undefined;
		} else if (!body) node = nodeOf(title, id);
		if (!node || !key || nodes.length >= MAX_NODES) return null;
		nodes.push(node);
		ids.set(key, id);
	}

	return graphToFlow(nodes, edges);
};

const MEMO = new Map<string, SaltFlow | null>();

/** Links between the same two screens are one, with every label: drawn apart, their labels would overlap. */
const joinLinks = (flow: SaltFlow | null): SaltFlow | null => {
	if (!flow) return null;
	const joined = new Map<string, { link: FlowLink; labels: string[] }>();
	for (const link of flow.links) {
		const key = `${link.from}>${link.to}`;
		const known = joined.get(key) ?? { link, labels: [] };
		if (link.label) known.labels.push(link.label);
		joined.set(key, known);
	}
	const links = [...joined.values()].map(({ link, labels }) => ({ ...link, label: labels.join(" / ") || undefined }));
	return { ...flow, links };
};

const read = (source: string): SaltFlow | null => {
	if (source.length > MAX_LENGTH) return null;
	const lines = dropBlockComments(source.replace(/\r\n?/g, "\n")).split("\n");
	// Each reader turns down what is not its own at once, so trying all three costs little.
	for (const parse of [parseActivity, parseBoxes, parseLegacy]) {
		const settings: Settings = {};
		const flow = joinLinks(parse(lines, settings));
		if (flow) return settings.title ? { ...flow, title: settings.title } : flow;
	}
	return null;
};

/**
 * A PlantUML diagram whose boxes are Salt screens -> the flow Gramax draws itself; null when the diagram holds
 * anything we do not draw, so it stays PlantUML's. Three ways of writing it are read, because agents use all three:
 * the activity diagram in its current and in its first syntax, and boxes with arrows. It is asked on every parse of an
 * article, so it never throws: a diagram it cannot read is not a flow, and the article around it stays readable.
 */
const parseSaltFlow = (source: string): SaltFlow | null => {
	const text = source ?? "";
	if (/^\s*@startsalt\b/.test(text)) return null;
	if (!text.includes("{{") && !/^[ \t]*(?:rectangle|card|frame|component|node|agent)\b[^\n]*\{[ \t]*$/im.test(text)) {
		return null;
	}
	if (MEMO.has(text)) return MEMO.get(text);

	let flow: SaltFlow | null;
	try {
		flow = read(text);
	} catch (error) {
		reportDiagramError(error, { type: "Salt", phase: "parse" });
		flow = null;
	}

	if (MEMO.size > 32) MEMO.clear();
	MEMO.set(text, flow);
	return flow;
};

export default parseSaltFlow;
