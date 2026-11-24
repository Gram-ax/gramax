import parseSalt, { type SaltBlock, type SaltCell } from "./parseSalt";
import saltInline from "./saltInline";

const SEPARATORS = new Map([
	["--", "solid"],
	["==", "double"],
	["..", "dotted"],
	["~~", "dashed"],
]);
const FRAMES = new Map([
	["+", "border"],
	["#", "all"],
	["!", "cols"],
	["-", "rows"],
	["S", "border"],
]);

const CHECKBOX = /^\[([xX ]?)\]\s*([\s\S]*)$/;
const RADIO = /^\(([xX ]?)\)\s*([\s\S]*)$/;
const BUTTON = /^\[([^[\]]+)\]$/;
const FIELD = /^"([\s\S]*)"$/;
const DROPLIST = /^\^([\s\S]*)\^$/;
const GRAY_LABEL = /^<color:#?gr[ae]y>/i;
const BOLD_LABEL = /^(?:<b>|\*\*)/i;

/** Salt has no button states, so the label says it: gray -- unavailable, bold -- the primary action. */
const button = (label: string): string => {
	const kind = GRAY_LABEL.test(label) ? " disabled" : BOLD_LABEL.test(label) ? " primary" : "";
	return `<span class="salt-button${kind}">${saltInline(label)}</span>`;
};

const droplist = (body: string): string => {
	const [value, ...items] = body.split("^");
	const list = items.length
		? `<span class="salt-list">${items.map((item) => `<span class="salt-item">${saltInline(item)}</span>`).join("")}</span>`
		: "";
	return `<span class="salt-drop"><span class="salt-input">${saltInline(value)}</span>${list}</span>`;
};

/** A Salt widget fills the whole cell, as in PlantUML: `[X]` and `()` only start it, the rest of the cell is a label. */
export const renderText = (cell: string): string => {
	if (cell === ".") return "";
	const check = CHECKBOX.exec(cell);
	if (check) return `<span class="salt-check${check[1].trim() ? " on" : ""}"></span>${saltInline(check[2])}`;
	const radio = RADIO.exec(cell);
	if (radio) return `<span class="salt-radio${radio[1].trim() ? " on" : ""}"></span>${saltInline(radio[2])}`;
	const label = BUTTON.exec(cell);
	if (label) return button(label[1]);
	const field = FIELD.exec(cell);
	if (field) {
		const width = Math.min(Math.max(field[1].length, 4), 80);
		return `<span class="salt-input" style="min-width:${width}ch">${saltInline(field[1].trimEnd())}</span>`;
	}
	const drop = DROPLIST.exec(cell);
	if (drop) return droplist(drop[1]);
	return saltInline(cell);
};

const renderCell = (cell: SaltCell): string => (typeof cell === "string" ? renderText(cell) : renderBlock(cell));

const tabs = (block: SaltBlock): string => {
	const [labels = [], ...rest] = block.rows;
	const active = Math.max(
		0,
		labels.findIndex((label) => typeof label === "string" && /<b>|\*\*/i.test(label)),
	);
	const strip = labels
		.map((label, k) => `<span class="salt-tab${k === active ? " on" : ""}">${renderCell(label)}</span>`)
		.join("");
	return `<div class="salt-tabs">${strip}</div>${rest.length ? grid({ mods: "", rows: rest }) : ""}`;
};

const menu = (block: SaltBlock): string => {
	const [bar = [], ...open] = block.rows;
	const opened = new Set(open.map(([name]) => name));
	const items = bar
		.map((item) => `<span class="salt-menu-item${opened.has(item) ? " on" : ""}">${renderCell(item)}</span>`)
		.join("");
	const named = new Set(bar);
	const lists = open
		.map(([name, ...entries]) => {
			const title = named.has(name) ? "" : `<span class="salt-menu-title">${renderCell(name)}</span>`;
			const rendered = entries.map((entry) => (entry === "-" ? "<hr>" : `<span>${renderCell(entry)}</span>`));
			return `<div class="salt-menu-list">${title}${rendered.join("")}</div>`;
		})
		.join("");
	return `<div class="salt-menu"><div class="salt-menu-bar">${items}</div>${lists}</div>`;
};

const depthOf = (row: SaltCell[] | undefined): number => {
	const first = row?.[0];
	return typeof first === "string" ? (/^\++/.exec(first)?.[0].length ?? 0) : 0;
};

const tree = (block: SaltBlock): string => {
	const rows = block.rows.map((row, k) => {
		const depth = Math.max(depthOf(row), 1);
		const [first, ...columns] = row;
		const label = typeof first === "string" ? renderText(first.replace(/^\++\s*/, "")) : renderCell(first);
		const mark = depthOf(block.rows[k + 1]) > depth ? " open" : "";
		const extra = columns.map((column) => `<span>${renderCell(column)}</span>`).join("");
		return `<div class="salt-tree-row"><span style="padding-left:${(depth - 1) * 1.25}em"><span class="salt-tree-mark${mark}"></span>${label}</span>${extra}</div>`;
	});
	return `<div class="salt-tree">${rows.join("")}</div>`;
};

const gridRow = (row: SaltCell[], columns: number): string => {
	const [only] = row;
	if (row.length === 1 && typeof only === "string" && SEPARATORS.has(only)) {
		return `<hr class="salt-separator ${SEPARATORS.get(only)}">`;
	}
	const cells: { cell: SaltCell; span: number }[] = [];
	for (const cell of row) {
		if (cell === "*" && cells.length) cells[cells.length - 1].span++;
		else cells.push({ cell, span: 1 });
	}
	const used = cells.reduce((sum, { span }) => sum + span, 0);
	if (cells.length) cells[cells.length - 1].span += columns - used;
	return cells
		.map(({ cell, span }) => {
			const box = typeof cell !== "string" ? " box" : "";
			const style = span > 1 ? ` style="grid-column:span ${span}"` : "";
			return `<div class="salt-cell${box}"${style}>${renderCell(cell)}</div>`;
		})
		.join("");
};

const grid = (block: SaltBlock): string => {
	const columns = block.rows.reduce((max, row) => Math.max(max, row.length), 1);
	const frames = [...new Set([...block.mods].map((mod) => FRAMES.get(mod)).filter(Boolean))];
	const body = block.rows.map((row) => gridRow(row, columns)).join("");
	const className = ["salt-grid", ...frames].join(" ");
	const html = `<div class="${className}" style="grid-template-columns:repeat(${columns},auto)">${body}</div>`;
	if (block.title === undefined) return html;
	return `<fieldset class="salt-group"><legend>${saltInline(block.title)}</legend>${html}</fieldset>`;
};

const renderBlock = (block: SaltBlock): string => {
	if (block.mods.includes("/")) return tabs(block);
	if (block.mods.includes("*")) return menu(block);
	if (block.mods.includes("T")) return tree(block);
	return grid(block);
};

/** Salt source -> the mockup's HTML, safe to put into the page as is. Never throws on any input. */
const renderSalt = (source: string): string =>
	`<div class="salt" inert style="contain:paint">${renderBlock(parseSalt(source))}</div>`;

export default renderSalt;
