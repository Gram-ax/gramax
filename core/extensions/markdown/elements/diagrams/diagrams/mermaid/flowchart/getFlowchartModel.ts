import yaml from "js-yaml";
import type { Mermaid } from "mermaid";
import type { Tone } from "../../kit/tokens";
import toneOf from "../../kit/tone";
import { decodeEntities } from "../native/entities";
import type { NativeDiagramSource } from "../native/NativeDiagram";
import readNativeDiagram from "../native/readNativeDiagram";

export type FlowchartShape =
	| "rect"
	| "round"
	| "subroutine"
	| "stadium"
	| "diamond"
	| "hexagon"
	| "cylinder"
	| "circle"
	| "doublecircle"
	| "odd"
	| "lean_right"
	| "lean_left"
	| "trapezoid"
	| "inv_trapezoid";

export type FlowchartDirection = "TB" | "BT" | "LR" | "RL";
export type FlowchartEnd = "none" | "arrow" | "circle" | "cross";
export type FlowchartStroke = "normal" | "thick" | "dotted" | "invisible";

export interface FlowchartRun {
	text: string;
	bold?: boolean;
	italic?: boolean;
	small?: boolean;
}

export type FlowchartLine = FlowchartRun[];

// The author's colours as the theme draws them: a tone, a dashed or a thick outline.
export interface FlowchartPaint {
	tone?: Tone;
	/** Filled with the accent: the one thing that is going on now, as the current step of a scenario. */
	accent?: boolean;
	dashed?: boolean;
	thick?: boolean;
}

export interface FlowchartNode {
	id: string;
	shape: FlowchartShape;
	label: FlowchartLine[];
	parent?: string;
	paint?: FlowchartPaint;
}

export interface FlowchartCluster {
	id: string;
	label: FlowchartLine[];
	parent?: string;
	direction?: FlowchartDirection;
	paint?: FlowchartPaint;
}

export interface FlowchartEdge {
	from: string;
	to: string;
	label: FlowchartLine[];
	start: FlowchartEnd;
	end: FlowchartEnd;
	stroke: FlowchartStroke;
	// A dotted line drawn thick as well: `-.->` with `stroke-width`, or `==>` with `stroke-dasharray`.
	thick?: boolean;
	minlen: number;
	tone?: Tone;
}

export interface FlowchartModel {
	title?: string;
	direction: FlowchartDirection;
	nodes: FlowchartNode[];
	clusters: FlowchartCluster[];
	edges: FlowchartEdge[];
}

// The 14 shapes of the classic syntax under the names `getData()` gives them; the `@{ shape }` ones stay mermaid's.
const SHAPES: Record<string, FlowchartShape> = {
	squareRect: "rect",
	roundedRect: "round",
	subroutine: "subroutine",
	stadium: "stadium",
	diamond: "diamond",
	hexagon: "hexagon",
	cylinder: "cylinder",
	circle: "circle",
	doublecircle: "doublecircle",
	odd: "odd",
	lean_right: "lean_right",
	lean_left: "lean_left",
	trapezoid: "trapezoid",
	inv_trapezoid: "inv_trapezoid",
};

const ENDS: Record<string, FlowchartEnd> = {
	arrow_point: "arrow",
	arrow_circle: "circle",
	arrow_cross: "cross",
};

const DIRECTIONS: Record<string, FlowchartDirection> = { TB: "TB", TD: "TB", BT: "BT", LR: "LR", RL: "RL" };

interface DataNode {
	id: string;
	label?: string;
	shape?: string;
	isGroup?: boolean;
	parentId?: string;
	dir?: string;
	link?: string;
	cssStyles?: string[];
	cssClasses?: string;
}

interface DataEdge {
	start: string;
	end: string;
	label?: string;
	arrowTypeStart?: string;
	arrowTypeEnd?: string;
	thickness?: string;
	minlen?: number;
}

interface Vertex {
	labelType?: string;
	classes: string[];
	styles: string[];
	link?: string;
	haveCallback?: boolean;
}

interface Edge {
	labelType?: string;
	style?: string[];
	interpolate?: string;
	classes?: string[];
}

interface FlowDb {
	getData: () => { nodes: DataNode[]; edges: DataEdge[] };
	getDirection: () => string | undefined;
	getVertices: () => Map<string, Vertex>;
	getEdges: () => Edge[] & { defaultStyle?: string[]; defaultInterpolate?: string };
	getClasses: () => Map<string, { styles: string[] }>;
	getSubGraphs: () => { id: string; nodes: string[]; labelType?: string }[];
	getDiagramTitle: () => string;
}

const MAYBE_FLOWCHART = /^\s*(flowchart|graph)\b/m;
const FRONTMATTER = /^\s*---\s*\n([\s\S]*?)\n\s*---\s*(\n|$)/;
const INIT_DIRECTIVE = /%%\{/;
const ICON = /\bfa[a-z]?:fa-/;
const BREAK = /<br\s*\/?>/i;
const TAG = /<\/?([a-z]+)[^>]*>/gi;
const HTML_ENTITY = /&(#\d+|#x[\da-f]+|[a-z]+);/gi;
const HTML_ENTITIES: Record<string, string> = { lt: "<", gt: ">", amp: "&", quot: '"', apos: "'", nbsp: "\u00a0" };
const STYLE_TAGS = new Set(["b", "strong", "i", "em", "small", "br"]);

// Settings in the code make mermaid draw it its own way; `db` already merges them with the global ones.
const hasOwnConfig = (text: string) => {
	if (INIT_DIRECTIVE.test(text)) return true;
	const frontmatter = FRONTMATTER.exec(text)?.[1];
	if (!frontmatter) return false;
	const data = yaml.load(frontmatter, { schema: yaml.JSON_SCHEMA }) as { config?: unknown } | null;
	return data?.config != null && (typeof data.config !== "object" || Object.keys(data.config).length > 0);
};

// `A@{ shape: diamond }` reads in `getData()` exactly as `A{…}`: the new syntax is seen only in the code.
const hasShapeSyntax = (text: string) =>
	text
		.split("\n")
		.filter((line) => !line.trim().startsWith("%%"))
		.some((line) => line.replace(/"[^"]*"/g, "").includes("@{"));

// A curve of a line or an animation on it are mermaid's to draw.
const hasLineSettings = (db: FlowDb) => {
	const edges = db.getEdges();
	return !!edges.defaultInterpolate || edges.some((edge) => edge.interpolate || edge.classes?.length);
};

const declarationsOf = (styles: string[]) =>
	new Map(
		styles.flatMap((style) =>
			style.split(";").flatMap((declaration) => {
				const at = declaration.indexOf(":");
				return at > 0
					? [[declaration.slice(0, at).trim().toLowerCase(), declaration.slice(at + 1).trim()] as const]
					: [];
			}),
		),
	);

const isDashed = (value: string | undefined) =>
	!!value && value.split(/[\s,]+/).some((part) => Number.parseFloat(part) > 0);

// Colour by the fill when it has one, by the outline otherwise; text colour and size stay the theme's.
const readPaint = (styles: string[]): FlowchartPaint | undefined => {
	const declarations = declarationsOf(styles);
	const tone = toneOf(declarations.get("fill")) ?? toneOf(declarations.get("stroke"));
	const paint: FlowchartPaint = {
		...(tone && { tone }),
		...(isDashed(declarations.get("stroke-dasharray")) && { dashed: true }),
		...(Number.parseFloat(declarations.get("stroke-width") ?? "") >= 2 && { thick: true }),
	};
	return Object.keys(paint).length ? paint : undefined;
};

const withPaint = (paint: FlowchartPaint | undefined) => (paint ? { paint } : {});

const hasColour = (styles: string[]) => {
	const declarations = declarationsOf(styles);
	return declarations.has("fill") || declarations.has("stroke");
};

// The zones of a chart, told apart: a subgraph at the top the author left without a colour takes the next tone.
// No purple: the tones Gramax picks itself stay those of its other diagrams.
const ZONE_TONES: Tone[] = ["blue", "green", "orange", "yellow"];

const escapeRegex = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// In the order the author wrote them: mermaid lists subgraphs its own way.
const toneZones = (clusters: (FlowchartCluster & { coloured: boolean })[], text: string): FlowchartCluster[] => {
	const written = (id: string) => {
		const at = text.search(new RegExp(`^\\s*subgraph\\s+${escapeRegex(id)}(?![\\w-])`, "m"));
		return at < 0 ? Number.POSITIVE_INFINITY : at;
	};
	const zones = clusters
		.filter((cluster) => !cluster.parent && !cluster.coloured)
		.sort((a, b) => written(a.id) - written(b.id));
	return clusters.map(({ coloured, ...cluster }) => {
		const zone = zones.findIndex((other) => other.id === cluster.id);
		return zone < 0
			? cluster
			: { ...cluster, paint: { ...cluster.paint, tone: ZONE_TONES[zone % ZONE_TONES.length] } };
	});
};

const nodeStyles = (db: FlowDb, id: string) => {
	const vertex = db.getVertices().get(id);
	const classes = db.getClasses();
	// `classDef default` and `classDef node` paint every node without naming them among the node's classes.
	const names = ["default", "node", ...vertex.classes.filter((name) => name !== "default" && name !== "node")];
	return [...names.flatMap((name) => classes.get(name)?.styles ?? []), ...vertex.styles];
};

// A subgraph takes its own classes and `style`, not the classes every node gets.
const clusterStyles = (db: FlowDb, group: DataNode) => {
	const classes = db.getClasses();
	const names = (group.cssClasses ?? "").split(/\s+/).filter(Boolean);
	return [...names.flatMap((name) => classes.get(name)?.styles ?? []), ...(group.cssStyles ?? [])];
};

const isHidden = (declarations: Map<string, string>) =>
	["transparent", "none"].includes(declarations.get("stroke") ?? "") ||
	Number.parseFloat(declarations.get("stroke-width") ?? "1") === 0;

// `linkStyle` paints a line: a tone by its colour, dashes and width by its own stroke.
const readLine = (db: FlowDb, index: number, stroke: FlowchartStroke) => {
	const edges = db.getEdges();
	const declarations = declarationsOf([...(edges.defaultStyle ?? []), ...(edges[index].style ?? [])]);
	if (stroke === "invisible" || isHidden(declarations)) return { stroke: "invisible" as const };
	const tone = toneOf(declarations.get("stroke"));
	const dashes = declarations.get("stroke-dasharray");
	const width = declarations.get("stroke-width");
	// The style is written over the line's own kind: either can be set apart from the other.
	const dotted = dashes === undefined ? stroke === "dotted" : isDashed(dashes);
	const thick = width === undefined ? stroke === "thick" : Number.parseFloat(width) >= 2;
	return {
		stroke: (dotted ? "dotted" : thick ? "thick" : "normal") as FlowchartStroke,
		...(dotted && thick && { thick: true }),
		...(tone && { tone }),
	};
};

// A subgraph with nothing inside, a title in markdown or a line into the whole subgraph is mermaid's to draw.
const hasSubgraphOfItsOwn = (db: FlowDb, data: ReturnType<FlowDb["getData"]>) => {
	const subgraphs = db.getSubGraphs();
	const ids = new Set(subgraphs.map((subgraph) => subgraph.id));
	if (subgraphs.some((subgraph) => !subgraph.nodes.length || subgraph.labelType === "markdown")) return true;
	return data.edges.some((edge) => ids.has(edge.start) || ids.has(edge.end));
};

const isDrawnByMermaid = (db: FlowDb, data: ReturnType<FlowDb["getData"]>, text: string) => {
	if (!data.nodes.some((node) => !node.isGroup)) return true;
	if (hasOwnConfig(text) || hasShapeSyntax(text) || hasLineSettings(db) || hasSubgraphOfItsOwn(db, data)) return true;
	const vertices = [...db.getVertices().values()];
	if (
		vertices.some(
			(vertex) =>
				vertex.labelType === "markdown" ||
				vertex.link ||
				vertex.haveCallback ||
				vertex.classes.includes("clickable"),
		)
	)
		return true;
	if (db.getEdges().some((edge) => edge.labelType === "markdown")) return true;
	const labels = [...data.nodes.map((node) => node.label ?? ""), ...data.edges.map((edge) => edge.label ?? "")];
	if (data.nodes.some((node) => !node.isGroup && !SHAPES[node.shape])) return true;
	return labels.some((label) => ICON.test(label) || hasOtherTags(label));
};

// Links, colours and other markup in a label are mermaid's to draw: a picture without them would lose them.
const hasOtherTags = (label: string) =>
	[...label.matchAll(TAG)].some((match) => !STYLE_TAGS.has(match[1].toLowerCase()));

// Mermaid passes a label with `<` or `&` through DOMPurify, which writes them back as entities.
const decodeHtmlEntities = (text: string) =>
	text.replace(HTML_ENTITY, (entity, code: string) => {
		if (code.startsWith("#x") || code.startsWith("#X"))
			return String.fromCodePoint(Number.parseInt(code.slice(2), 16));
		if (code.startsWith("#")) return String.fromCodePoint(Number(code.slice(1)));
		return HTML_ENTITIES[code.toLowerCase()] ?? entity;
	});

const trimLine = (runs: FlowchartRun[]): FlowchartLine => {
	if (runs.length) {
		runs[0].text = runs[0].text.trimStart();
		runs[runs.length - 1].text = runs[runs.length - 1].text.trimEnd();
	}
	return runs.filter((run) => run.text);
};

// One pass over the label: `<br>` starts a line, and a style opened before it goes on after it.
export const readLabel = (label: string): FlowchartLine[] => {
	const lines: FlowchartRun[][] = [[]];
	const style = { bold: 0, italic: 0, small: 0 };
	const push = (raw: string) => {
		const text = decodeEntities(decodeHtmlEntities(raw)).replace(/\s+/g, " ");
		if (!text) return;
		lines[lines.length - 1].push({
			text,
			...(style.bold && { bold: true }),
			...(style.italic && { italic: true }),
			...(style.small && { small: true }),
		});
	};
	let at = 0;
	for (const match of label.matchAll(TAG)) {
		push(label.slice(at, match.index));
		at = match.index + match[0].length;
		const name = match[1].toLowerCase();
		if (BREAK.test(match[0])) lines.push([]);
		const step = match[0].startsWith("</") ? -1 : 1;
		if (name === "b" || name === "strong") style.bold = Math.max(0, style.bold + step);
		if (name === "i" || name === "em") style.italic = Math.max(0, style.italic + step);
		if (name === "small") style.small = Math.max(0, style.small + step);
	}
	push(label.slice(at));
	return lines.map(trimLine).filter((line, index, all) => line.length || (index > 0 && index < all.length - 1));
};

export const readFlowchartModel = ({ diagram, text, title }: NativeDiagramSource): FlowchartModel | null => {
	const db = diagram.db as unknown as FlowDb;
	const data = db.getData();
	if (isDrawnByMermaid(db, data, text)) return null;

	return {
		title: decodeEntities(db.getDiagramTitle()) || title || undefined,
		direction: DIRECTIONS[db.getDirection() ?? ""] ?? "TB",
		nodes: data.nodes
			.filter((node) => !node.isGroup)
			.map((node) => ({
				id: node.id,
				shape: SHAPES[node.shape],
				label: readLabel(node.label ?? node.id),
				...(node.parentId && { parent: node.parentId }),
				...withPaint(readPaint(nodeStyles(db, node.id))),
			})),
		clusters: toneZones(
			data.nodes
				.filter((node) => node.isGroup)
				.map((node) => ({
					id: node.id,
					label: readLabel(node.label ?? node.id),
					...(node.parentId && { parent: node.parentId }),
					...(DIRECTIONS[node.dir ?? ""] && { direction: DIRECTIONS[node.dir] }),
					...withPaint(readPaint(clusterStyles(db, node))),
					coloured: hasColour(clusterStyles(db, node)),
				})),
			text,
		),
		edges: data.edges.map((edge, index) => ({
			from: edge.start,
			to: edge.end,
			label: readLabel(edge.label ?? ""),
			start: ENDS[edge.arrowTypeStart] ?? "none",
			end: ENDS[edge.arrowTypeEnd] ?? "none",
			minlen: edge.minlen ?? 1,
			...readLine(db, index, (edge.thickness as FlowchartStroke) ?? "normal"),
		})),
	};
};

// `flowchart` and `graph` parse to `flowchart-v2`; `flowchart` is the old renderer's name. `flowchart-elk` is mermaid's.
export const FLOWCHART_TYPES = ["flowchart-v2", "flowchart"] as const;

const FLOWCHART_READERS = FLOWCHART_TYPES.map((type) => ({ type, getModel: readFlowchartModel }));

// Call inside `withMermaid`: the database is shared and read right after the parse.
const getFlowchartModel = async (mermaid: Mermaid, text: string): Promise<FlowchartModel | null> => {
	if (!MAYBE_FLOWCHART.test(text)) return null;
	return (await readNativeDiagram(mermaid, text, FLOWCHART_READERS))?.model ?? null;
};

export default getFlowchartModel;
