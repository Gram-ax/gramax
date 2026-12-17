export const DIAGRAM_FONT_FAMILY = `-apple-system, BlinkMacSystemFont, Roboto, Helvetica Neue, Arial, sans-serif`;

export interface DiagramFont {
	size: number;
	weight: number;
}

export const diagramFont = ({ size, weight }: DiagramFont) => `${weight} ${size}px ${DIAGRAM_FONT_FAMILY}`;

export const FONTS = {
	title: { size: 14, weight: 600 },
	node: { size: 14, weight: 400 },
	label: { size: 12, weight: 400 },
	group: { size: 12, weight: 600 },
	// The marks of a scale: dates under a Gantt, the number of a step.
	scale: { size: 10, weight: 400 },
} satisfies Record<string, DiagramFont>;

export const LINE_HEIGHT = { node: 20, label: 16 };

// A text stands on its baseline, lowered by half a capital: its capitals are centred on its y in every engine.
// `dominant-baseline: central` centres the font's em box instead, a pixel low with the system fonts.
export const TEXT_DY = "0.35em";

export const BOLD_WEIGHT = 600;
export const SMALL_SCALE = 0.85;

// Theme variables with the light theme as fallback. Only a browser resolves them: sharp (librsvg) on docportal/cli
// paints `hsl(var(…))` and `color-mix()` black, so a diagram exported there must not be rasterised from this SVG.
export const themeColor = (variable: string, light: string) => `var(${variable}, ${light})`;

const kitColor = (variable: string, light: string) => `hsl(${themeColor(variable, light)})`;

export const PALETTE = {
	danger: themeColor("--color-danger", "#ff3131"),
	// The one thing that is going on now -- a Gantt task in progress, the current step of a scenario -- in the colour
	// Gramax marks what is selected with: the selected block, the selected cells.
	accent: themeColor("--color-focus", "#0563d6"),
	onAccent: themeColor("--color-white", "#ffffff"),
};

export const TONES = {
	green: {
		fill: themeColor("--color-highlight-green", "hsl(120 71% 85%)"),
		accent: themeColor("--color-icon-green", "hsl(120 71% 35%)"),
	},
	red: {
		fill: themeColor("--color-highlight-red", "hsl(340 100% 91%)"),
		accent: themeColor("--color-icon-red", "hsl(340 100% 35%)"),
	},
	purple: {
		fill: themeColor("--color-highlight-purple", "hsl(247 100% 92%)"),
		accent: themeColor("--color-icon-purple", "hsl(247 100% 35%)"),
	},
	blue: {
		fill: themeColor("--color-highlight-blue", "hsl(194 100% 80%)"),
		accent: themeColor("--color-icon-blue", "hsl(194 100% 35%)"),
	},
	orange: {
		fill: themeColor("--color-highlight-orange", "hsl(16 100% 89%)"),
		accent: themeColor("--color-icon-orange", "hsl(16 100% 35%)"),
	},
	yellow: {
		fill: themeColor("--color-highlight-yellow", "hsl(44 98% 82%)"),
		accent: themeColor("--color-icon-yellow", "hsl(44 98% 35%)"),
	},
};

export type Tone = keyof typeof TONES;

export const TONE_STROKE_OPACITY = 0.5;
export const TONE_GROUP_OPACITY = 0.4;

const INK = themeColor("--primary-fg", "240 6% 10%");

// Every outline -- a card, a frame, a keyword -- is one tone of ink, lighter than a line.
const OUTLINE_OPACITY = 0.3;
const OUTLINE = `hsl(${INK} / ${OUTLINE_OPACITY})`;

// Text is in ink whoever wrote it; only what a diagram writes by itself -- a scale, a keyword -- is muted.
export const MUTED_TEXT = kitColor("--muted", "240 4% 46%");

export const NODE = {
	fill: kitColor("--secondary-bg", "0 0% 100%"),
	border: OUTLINE,
	text: kitColor("--primary-fg", "240 6% 10%"),
	// A card the reader can press answers the pointer as the other pressable surfaces of Gramax do.
	hover: kitColor("--secondary-bg-hover", "240 5% 93%"),
	radius: 8,
	padding: { x: 12, y: 7 },
};

// A question is a diamond cut at the top and the bottom, as in DRAKON: a point on either side, rounded off.
export const QUESTION = {
	padding: { x: 12, y: 5 },
	radius: 6,
};

export const GROUP = {
	fill: `color-mix(in srgb, ${MUTED_TEXT} 5%, ${NODE.fill})`,
	border: NODE.border,
	radius: 12,
};

// A note is a comment: a warm bubble, as the note block of an article, with one sharp corner towards what it is about.
// Its outline is as soft as every other one, only warm.
export const NOTE = {
	fill: kitColor("--status-warning-bg", "33 100% 96%"),
	border: `hsl(${themeColor("--status-warning", "26 90% 37%")} / ${OUTLINE_OPACITY})`,
	radius: 12,
	padding: { x: 10, y: 7 },
};

// A line is ink with opacity: grey on the page, darker than any tint it crosses. An edge draws its line and heads in
// solid ink and fades as a whole, so a head over its line leaves no darker spot.
export const EDGE_OPACITY = 0.5;
// The main line of a diagram, a message between participants, stands out from the lines it crosses.
export const EDGE_STRONG_OPACITY = 0.85;

export const EDGE = {
	line: `hsl(${INK} / ${EDGE_OPACITY})`,
	ink: `hsl(${INK})`,
	width: 1,
	arc: 12,
	dash: "3 4",
};

// A label is a pill on its line; a radius past half the height is clipped to it, as CSS does.
export const LABEL = {
	fill: `color-mix(in srgb, ${MUTED_TEXT} 16%, ${NODE.fill})`,
	padding: { x: 9, y: 3 },
	radius: 10,
};

// A diagram's title stands in a band of its own above the picture, a group's title in a band at the top of its frame.
export const TITLE_BAND = { diagram: 30, group: 26 };

// The widths a text wraps at: a card's inside its padding, a label's on its line, in a note or in a question.
export const WRAP_WIDTH = { node: 240 - 2 * NODE.padding.x, label: 200 };

// A grid stands behind everything else: a hairline of ink.
export const GRID = { line: `hsl(${INK} / 0.1)` };

export const CYLINDER_CAP = 5;
export const SUBROUTINE_BAR = 8;
export const DOUBLE_CIRCLE_GAP = 4;
