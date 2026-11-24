import type { FlowArm, FlowBranch, FlowItem, FlowNode, SaltFlow } from "./parseSaltFlow";
import renderSalt from "./renderSalt";
import saltInline from "./saltInline";

/** Room for an arrowhead: the line and its head are drawn by the kit's Edge (`useSaltFlowLines`). */
const HEAD = '<span class="salt-flow-head"></span>';

/** What an arrow meets at its end: the card of a screen sits inside the screen's padding, a title or a step does not. */
type End = "screen" | "title" | "step" | "question" | "fork";

const topOf = (item: FlowItem): End =>
	item.kind === "branch"
		? item.question
			? "question"
			: "fork"
		: item.kind === "screen" && !item.title
			? "screen"
			: item.kind === "screen"
				? "title"
				: "step";

const words = (...parts: (string | undefined)[]): string | undefined => parts.filter(Boolean).join(" · ") || undefined;

interface EdgeOptions {
	label?: string;
	from?: End | "branch";
	to?: End;
	kind?: "arm" | "tail";
}

/**
 * A line down the column; a label stands in it, between two pieces of the line, so it sits halfway and a long one
 * wraps. An arrowhead when the line ends at a screen or a step.
 */
const edge = ({ label, from, to, kind }: EdgeOptions): string => {
	const classes = ["salt-flow-edge"];
	if (kind) classes.push(kind);
	if (label) classes.push("labelled");
	if (from) classes.push(`from-${from}`);
	if (to) classes.push(`to-${to}`);
	const head = to && to !== "question" && to !== "fork" ? HEAD : "";
	const line = '<span class="salt-flow-line"></span>';
	const text = label ? `<span class="salt-flow-label">${saltInline(label)}</span>${line}` : "";
	return `<div class="${classes.join(" ")}">${line}${text}${head}</div>`;
};

const lines = (text: string) => text.split("\n").map(saltInline).join("<br>");

const notesHtml = (item: FlowNode, side: "left" | "right") =>
	`<div class="salt-flow-notes ${side}">${(item.notes ?? [])
		.filter((note) => note.side === side)
		.map((note) => `<div class="salt-flow-note">${lines(note.text)}</div>`)
		.join("")}</div>`;

/** A screen or a step; with notes, the notes stand beside it and it stays on the column's middle. */
const nodeHtml = (item: FlowNode): string => {
	const body =
		item.kind === "step"
			? `<div class="salt-flow-step">${lines(item.text)}</div>`
			: `${item.title ? `<div class="salt-flow-title">${saltInline(item.title)}</div>` : ""}${renderSalt(item.salt)}`;
	if (!item.notes?.length) {
		return item.kind === "step"
			? body.replace('<div class="salt-flow-step">', `<div class="salt-flow-step" data-node="${item.id}">`)
			: `<div class="salt-flow-screen" data-node="${item.id}">${body}</div>`;
	}
	const kind = item.kind === "step" ? "step" : "screen";
	return `<div class="salt-flow-noted ${kind}" data-node="${item.id}">${notesHtml(item, "left")}<div class="salt-flow-body">${body}</div>${notesHtml(item, "right")}</div>`;
};

const goesOn = (branch: FlowBranch, after: boolean) => after && branch.arms.some((arm) => !arm.ends);

/**
 * Items one under another. `after` -- the column goes on below them (an arm whose branch meets again): then the last
 * item reaches down to the meeting line. No arrow leads to an item after a stop, nor below ways that all stopped.
 */
const column = (items: FlowItem[], after: boolean): string =>
	items
		.map((item, k) => {
			const previous = items[k - 1];
			const isLast = k === items.length - 1;
			const html = item.kind === "branch" ? branchHtml(item, isLast ? after : true) : nodeHtml(item);
			if (!previous) return html;
			if (item.cut || (previous.kind === "branch" && !goesOn(previous, true))) {
				return `<div class="salt-flow-gap"></div>${html}`;
			}
			const from = previous.kind === "branch" ? "branch" : previous.kind;
			return edge({ label: item.via, from, to: topOf(item) }) + html;
		})
		.join("");

/**
 * The halves of a way's column that a line across its branch covers, `from` and `to` in widths of a column: `l` the
 * left one, `r` the right one. A page without scripts draws those lines from these classes (salt.css).
 */
const across = (index: number, from: number, to: number, name: string) => [
	from <= index && to >= index + 0.5 ? `${name}-l` : "",
	from <= index + 0.5 && to >= index + 1 ? `${name}-r` : "",
];

const armHtml = (arm: FlowArm, index: number, count: number, meets: boolean, bars: string[]): string => {
	const offset = (count - 1) / 2 - index;
	const side = offset > 0 ? "to-right" : offset < 0 ? "to-left" : "middle";
	const reaches = meets && !arm.ends;
	const [first] = arm.items;
	const last = arm.items.at(-1);
	const enter = first
		? edge({ label: words(arm.label, first.via), to: topOf(first), kind: "arm" })
		: edge({ label: arm.label, kind: "arm" });
	const tail = reaches
		? edge({
				label: arm.out,
				from: !last ? undefined : last.kind === "branch" ? "branch" : last.kind,
				kind: "tail",
			})
		: "";
	const classes = ["salt-flow-arm", side, reaches ? "reaches" : "", ...bars].filter(Boolean).join(" ");
	return `<div class="${classes}">${enter}${column(arm.items, reaches)}${tail}</div>`;
};

/**
 * The question, then the arms side by side in equal columns, each joined to the column's middle. A way past the
 * branch -- an `if` without `else` -- is a line of its own only where the ways meet again; else it leads nowhere.
 */
function branchHtml(branch: FlowBranch, after: boolean): string {
	const meets = goesOn(branch, after);
	const question = branch.question
		? `<div class="salt-flow-question">${saltInline(branch.question)}</div>${edge({ from: "question", to: "fork" })}`
		: "";
	const drawn = meets ? branch.arms : branch.arms.filter((arm) => arm.label || arm.items.length);
	const shown = drawn.length ? drawn : branch.arms;
	const count = shown.length;
	const reaching = shown.map((arm) => meets && !arm.ends);
	const [first, last] = [reaching.indexOf(true), reaching.lastIndexOf(true)];
	// The ways fork from the column's middle out to the outermost ones, and meet back there from those that reach it.
	const bars = (k: number) => [
		...across(k, 0.5, count - 0.5, "fork"),
		...(first < 0 ? [] : across(k, Math.min(first + 0.5, count / 2), Math.max(last + 0.5, count / 2), "meet")),
	];
	const arms = shown.map((arm, k) => armHtml(arm, k, count, meets, bars(k))).join("");
	const style = `grid-template-columns:repeat(${shown.length},1fr)`;
	return `${question}<div class="salt-flow-branch${meets ? " meets" : ""}" style="${style}">${arms}</div>`;
}

const ATTRIBUTE: Record<string, string> = { "&": "&amp;", '"': "&quot;", "<": "&lt;", ">": "&gt;", "'": "&#39;" };

/**
 * The flow -> HTML, safe to put into the page as is: screens through `renderSalt`, every label through `saltInline`.
 * The column only leaves room for its lines; they, and the links -- arrows back or across, kept in `data-links` --
 * are drawn once the screens are in place (`useSaltFlowLines`).
 */
const renderSaltFlow = (flow: SaltFlow): string => {
	const links = flow.links.map(({ from, to, label }) => ({ from, to, label: label ? saltInline(label) : "" }));
	const data = links.length
		? ` data-links="${JSON.stringify(links).replace(/[&"<>']/g, (char) => ATTRIBUTE[char])}"`
		: "";
	const title = flow.title ? `<div class="salt-flow-heading">${saltInline(flow.title)}</div>` : "";
	return `<div class="salt-flow" inert${data}>${title}${column(flow.items, false)}</div>`;
};

export default renderSaltFlow;
