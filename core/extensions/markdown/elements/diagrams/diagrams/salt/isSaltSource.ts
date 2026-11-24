import { parseScale } from "@ext/markdown/elements/diagrams/logic/getAttrs";
import parseDiagramInfo from "@ext/markdown/elements/diagrams/logic/parseDiagramInfo";
import { formatBraceAttrs, parseBraceAttrs } from "@ext/markdown/logic/braceAttrs";
import parseSaltFlow from "./parseSaltFlow";

/** PlantUML that is a single mockup: `@startsalt`. */
export const isSaltMockup = (source?: string): boolean => /^\s*@startsalt\b/.test(source ?? "");

/**
 * PlantUML Gramax draws itself wherever it is written: a mockup (`@startsalt`), or a flow whose boxes are Salt screens
 * and which uses nothing else (`parseSaltFlow`).
 */
const isSaltSource = (source?: string): boolean => isSaltMockup(source) || parseSaltFlow(source) !== null;

const PLANT_UML = new Set(["plantuml", "plant-uml"]);

/**
 * A `plant-uml` or `plantuml` code block holding Salt: read as a `salt` block, written back under its own language.
 * Only a bare language or one with `{name=value}` markup: other info strings (`plantuml:Окно`, `plantuml linenums`,
 * `plantuml {}`) would not survive the way back, so such a block stays what it was.
 */
export const isSaltFence = (info: string, content: string): boolean => {
	const text = (info ?? "").trim();
	const brace = text.indexOf("{");
	const language = brace === -1 ? text : text.slice(0, brace).trim();
	const markup = brace === -1 || (text.endsWith("}") && parseBraceAttrs(text.slice(brace)) !== null);
	return PLANT_UML.has(language) && markup && isSaltSource(content);
};

/** A code block Gramax draws as a UI mockup: a `salt` block, or Salt written as PlantUML. */
export const isSaltBlock = (info: string, content: string): boolean =>
	parseDiagramInfo(info).name === "salt" || isSaltFence(info, content);

/**
 * The info string Salt written as PlantUML goes back under, from the node's attributes: `language` holds the string
 * the block was read with. Until the title, scale or float change it is that string, so other markup and its quoting
 * survive; after that it is rebuilt with that markup kept.
 */
export const saltFenceInfo = (node: Readonly<Record<string, unknown>>): string => {
	const language = node.language as string;
	const { name, attrs } = parseDiagramInfo(language);
	const markup = { title: node.title, scale: node.scale, float: node.float };
	const read = { title: attrs.title, scale: parseScale(attrs.scale), float: attrs.float };
	if (Object.keys(markup).every((key) => (markup[key] ?? null) === (read[key] ?? null))) return language;
	const braces = formatBraceAttrs({ ...attrs, ...(markup as Record<string, string>) });
	return braces ? `${name} ${braces}` : name;
};

export default isSaltSource;
