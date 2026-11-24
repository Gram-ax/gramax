import parseSalt, { type SaltBlock } from "./parseSalt";
import parseSaltFlow, { type FlowItem } from "./parseSaltFlow";
import { renderText } from "./renderSalt";
import { decodeEntities } from "./saltInline";

const ICON = /<span class="salt-icon">[^<]*<\/span>/g;
const INPUT = /<input\b[^>]*>/g;
const SHOWN = /\s(?:value|placeholder)="([^"]*)"/g;
const BREAK = /<\/?(?:div|p|ul|ol|li|select|option|textarea|button|progress|meter|br|hr)\b[^>]*>/g;
/** A box or a radio shows no text of its own: its `value` is what a form would send. */
const shownBy = (input: string): string[] =>
	/\stype="(?:checkbox|radio)"/.test(input) ? [] : [...input.matchAll(SHOWN)].map(([, value]) => value);
const hasLetters = (text: string) => /[\p{L}\p{N}]/u.test(text);

/**
 * A cell is one run of text: inline markup does not split it, a droplist item, a block element and a line break do.
 * A field reads as what it shows: its value or placeholder.
 */
const cellTexts = (cell: string, inTree: boolean): string[] =>
	renderText(inTree ? cell.replace(/^\++\s*/, "") : cell)
		.replace(ICON, "")
		.replace(INPUT, (input) => `\n${shownBy(input).join("\n")}\n`)
		.replace(BREAK, "\n")
		.replace(/<span class="salt-item">/g, "\n")
		.replace(/<[^>]*>/g, "")
		.split("\n")
		.map((text) => decodeEntities(text).replace(/\s+/g, " ").trim())
		.filter(hasLetters);

const blockTexts = (block: SaltBlock): string[] => [
	...(block.title ? cellTexts(block.title, false) : []),
	...block.rows
		.flat()
		.flatMap((cell) => (typeof cell === "string" ? cellTexts(cell, block.mods.includes("T")) : blockTexts(cell))),
];

const textOf = (text: string | undefined): string[] => (text ? cellTexts(text, false) : []);

const flowTexts = (items: FlowItem[]): string[] =>
	items.flatMap((item) => {
		const via = textOf(item.via);
		if (item.kind === "branch") {
			const arms = item.arms.flatMap((arm) => [
				...textOf(arm.label),
				...flowTexts(arm.items),
				...textOf(arm.out),
			]);
			return [...via, ...textOf(item.question), ...arms];
		}
		const notes = (item.notes ?? []).flatMap((note) => note.text.split("\n").flatMap(textOf));
		if (item.kind === "step") return [...via, ...item.text.split("\n").flatMap(textOf), ...notes];
		return [...via, ...textOf(item.title), ...blockTexts(parseSalt(item.salt)), ...notes];
	});

/**
 * What a reader sees written in the mockup: labels, values, list items. No markup, no icons. In a flow -- every
 * screen in order, and the labels of its arrows.
 */
const saltText = (source: string): string[] => {
	const flow = parseSaltFlow(source);
	if (!flow) return blockTexts(parseSalt(source));
	return [...textOf(flow.title), ...flowTexts(flow.items), ...flow.links.flatMap((link) => textOf(link.label))];
};

export default saltText;
