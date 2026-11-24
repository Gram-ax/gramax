/**
 * Numbering references declared by `getWordDocumentStyles`.
 *
 * `docx` serializes a paragraph's numbering as the placeholder `{<reference>-<level>}`.
 * The plain export lets `Packer` resolve it; the template export resolves it itself in
 * `TemplateProcessor` against the template's own numbering styles. Both sides read this map,
 * so a new reference has to be added here and nowhere else.
 */
export const NUMBERING_TEMPLATE_STYLE_LINKS = {
	orderedList: "OrderedList",
	bulletList: "BulletList",
	taskList: "TaskList",
	taskListChecked: "TaskList",
} as const;

export type NumberingReference = keyof typeof NUMBERING_TEMPLATE_STYLE_LINKS;

export const TASK_LIST_REFERENCE = "taskList" satisfies NumberingReference;
export const TASK_LIST_CHECKED_REFERENCE = "taskListChecked" satisfies NumberingReference;

const ORDERED_LIST_REFERENCE = "orderedList" satisfies NumberingReference;

/** A list started at 1 uses the base reference; any other start gets its own, with the level the start belongs to. */
export const orderedListReference = (start: number, level: number) =>
	start === 1 ? ORDERED_LIST_REFERENCE : `${ORDERED_LIST_REFERENCE}-${start}-${level}`;

const ORDERED_LIST_START_REGEX = new RegExp(`^${ORDERED_LIST_REFERENCE}-(\\d+)-(\\d+)$`);

/** `orderedList-7-1` -> { base: "orderedList", start: 7, level: 1 }; `bulletList` -> { base: "bulletList" }. */
export const parseNumberingReference = (
	reference: string,
): { base: NumberingReference; start?: number; level?: number } => {
	const withStart = reference.match(ORDERED_LIST_START_REGEX);
	if (withStart) return { base: ORDERED_LIST_REFERENCE, start: Number(withStart[1]), level: Number(withStart[2]) };
	return { base: reference as NumberingReference };
};

// Longest first: otherwise the "taskList" branch would shadow "taskListChecked".
const alternation = Object.keys(NUMBERING_TEMPLATE_STYLE_LINKS)
	.sort((a, b) => b.length - a.length)
	.map((reference) => (reference === ORDERED_LIST_REFERENCE ? `${reference}(?:-\\d+-\\d+)?` : reference))
	.join("|");

/** Matches a serialized numbering placeholder, capturing the reference name (with its start and level, if any). */
export const NUMBERING_PLACEHOLDER_REGEX = new RegExp(`\\{(${alternation})-\\d+\\}`);
