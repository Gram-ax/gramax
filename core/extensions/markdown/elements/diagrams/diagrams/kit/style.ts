import {
	BOLD_WEIGHT,
	diagramFont,
	EDGE,
	EDGE_OPACITY,
	EDGE_STRONG_OPACITY,
	FONTS,
	GRID,
	GROUP,
	LABEL,
	MUTED_TEXT,
	NODE,
	NOTE,
	PALETTE,
	TONE_GROUP_OPACITY,
	TONE_STROKE_OPACITY,
	TONES,
	type Tone,
} from "./tokens";

// The root class of every diagram drawn with the kit. Inline `<style>` applies to the whole page, so each rule is
// under it: one stronger than an engine's `.gx-<engine> text`, whichever diagram comes first on the page.
export const DIAGRAM_CLASS = "gx-diagram";

export const PRESSABLE_HOVER_FILL = NODE.hover;

const rule = (selector: string, body: string) =>
	`${selector
		.split(",")
		.map((part) => `.${DIAGRAM_CLASS} ${part.trim()}`)
		.join(",")}{${body}}`;

const text = (font: { size: number; weight: number }, fill: string) => `font:${diagramFont(font)};fill:${fill}`;

const toneRules = (tone: Tone) => {
	const { fill, accent } = TONES[tone];
	return [
		rule(`.gx-tone-${tone}`, `fill:${fill};stroke:${accent};stroke-opacity:${TONE_STROKE_OPACITY}`),
		rule(`.gx-group.gx-tone-${tone}`, `fill-opacity:${TONE_GROUP_OPACITY}`),
		rule(`.gx-edge-tone-${tone}`, `stroke:${accent}`),
		rule(`.gx-edge-head-filled.gx-edge-tone-${tone}`, `fill:${accent};stroke:none`),
	];
};

export const KIT_STYLE = [
	rule(".gx-title", text(FONTS.title, NODE.text)),
	rule(".gx-text-node", text(FONTS.node, NODE.text)),
	rule(".gx-text-label", text(FONTS.label, NODE.text)),
	rule(".gx-text-group", text(FONTS.group, NODE.text)),
	rule(".gx-text-keyword", text(FONTS.group, MUTED_TEXT)),
	rule(".gx-text-scale", text(FONTS.scale, MUTED_TEXT)),
	rule(".gx-text-danger", text({ ...FONTS.label, weight: BOLD_WEIGHT }, PALETTE.onAccent)),
	rule(".gx-on-accent", `fill:${PALETTE.onAccent}`),
	rule(".gx-card", `fill:${NODE.fill};stroke:${NODE.border};stroke-width:1`),
	rule(".gx-card.gx-card-rim", "fill:none"),
	rule(".gx-card.gx-card-accent", `fill:${PALETTE.accent};stroke:${PALETTE.accent}`),
	rule(".gx-pressable", "cursor:pointer"),
	rule(".gx-pressable .gx-card", "transition:fill .15s"),
	rule(".gx-pressable:hover .gx-card", `fill:${PRESSABLE_HOVER_FILL}`),
	rule(".gx-pressable:hover .gx-card.gx-card-rim", "fill:none"),
	rule(".gx-group", `fill:${GROUP.fill};stroke:${GROUP.border};stroke-width:1`),
	rule(".gx-frame", `fill:none;stroke:${GROUP.border};stroke-width:1`),
	rule(".gx-grid", `stroke:${GRID.line};stroke-width:1`),
	rule(".gx-note", `fill:${NOTE.fill};stroke:${NOTE.border};stroke-width:1`),
	rule(".gx-label", `fill:${LABEL.fill}`),
	rule(".gx-label-danger", `fill:${PALETTE.danger}`),
	rule(".gx-label-keyword", `fill:${NODE.fill};stroke:${GROUP.border};stroke-width:1`),
	rule(".gx-edge-group", `opacity:${EDGE_OPACITY}`),
	rule(".gx-edge-group.gx-edge-strong", `opacity:${EDGE_STRONG_OPACITY}`),
	rule(".gx-edge-group.gx-edge-toned", "opacity:1"),
	rule(
		".gx-edge",
		`fill:none;stroke:${EDGE.ink};stroke-width:${EDGE.width};stroke-linecap:round;stroke-linejoin:round`,
	),
	rule(".gx-edge-head", `fill:none;stroke:${EDGE.ink};stroke-linecap:round;stroke-linejoin:round`),
	rule(".gx-edge-head-filled", `fill:${EDGE.ink};stroke:none`),
	rule(".gx-edge-head-circle", `fill:${NODE.fill}`),
	rule(".gx-dashed", `stroke-dasharray:${EDGE.dash}`),
	rule(".gx-thick", "stroke-width:2"),
	...(Object.keys(TONES) as Tone[]).flatMap(toneRules),
].join("\n");

const KIT_CLASSES = [...new Set(KIT_STYLE.match(/\.gx-[\w-]+/g))].filter((name) => name !== `.${DIAGRAM_CLASS}`);

// The kit's classes an engine's own style sets again: they would repaint every diagram on the page.
export const kitOverrides = (engineStyle: string) =>
	KIT_CLASSES.filter((name) => new RegExp(`\\${name}(?![\\w-])`).test(engineStyle));
