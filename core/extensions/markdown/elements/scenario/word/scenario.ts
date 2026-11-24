import docx from "@dynamicImports/docx";
import type { Tag } from "@ext/markdown/core/render/logic/Markdoc";
import { getPrintOrder, getStepsById } from "@ext/markdown/elements/scenario/logic/scenarioGraph";
import { sameTitle } from "@ext/markdown/elements/scenario/logic/stepId";
import normalizeStepAttrs from "@ext/markdown/elements/scenario/model/normalizeStepAttrs";
import { generateBookmarkName } from "@ext/wordExport/generateBookmarkName";
import type { WordBlockChild } from "@ext/wordExport/options/WordTypes";
import type { FileChild } from "@ext/wordExport/types";
import type { JSONContent } from "@tiptap/core";

const BOOKMARK_ID = 1;

type ExportNode = Tag | JSONContent;
const nameOf = (node: ExportNode) => ("name" in node ? node.name : node.type);
const attrsOf = (node: ExportNode) =>
	(("attributes" in node ? node.attributes : node.attrs) ?? {}) as Record<string, unknown>;
const childrenOf = (node: ExportNode) =>
	((("children" in node ? node.children : node.content) ?? []) as ExportNode[]).filter(
		(child) => child && typeof child === "object",
	);

/**
 * A scenario on paper, as in print: every step in the order of the choices, its title, its blocks and its choices,
 * each choice a link to the step it leads to.
 */
export const scenarioWordLayout: WordBlockChild = async ({ state, tag, addOptions, wordRenderContext }) => {
	const { Paragraph, TextRun, BookmarkStart, BookmarkEnd, InternalHyperlink } = await docx();
	const nodes = childrenOf(tag).filter((child) => nameOf(child) === "step");
	const steps = nodes.map((node) => normalizeStepAttrs(attrsOf(node)));
	// By place, not by id: markdown can repeat an id or leave it out, and each step is still exported once.
	const place = new Map(steps.map((step, index) => [step, index]));
	const stepById = getStepsById(steps);
	// Named by the step id alone, as a heading is by its anchor, so a link `article#step` lands on the step.
	const bookmark = (stepId: string) =>
		generateBookmarkName(wordRenderContext.order, wordRenderContext.articleName, stepId);

	const result: FileChild[] = [];
	const title = attrsOf(tag).title;
	if (typeof title === "string" && title)
		result.push(new Paragraph({ keepNext: true, children: [new TextRun({ text: title, bold: true, size: 28 })] }));
	for (const step of getPrintOrder(steps)) {
		result.push(
			new Paragraph({
				keepNext: true,
				children: [
					new BookmarkStart(bookmark(step.id), BOOKMARK_ID),
					new TextRun({ text: step.title, bold: true }),
					new BookmarkEnd(BOOKMARK_ID),
				],
			}),
		);
		for (const child of childrenOf(nodes[place.get(step)])) {
			result.push(...(await state.renderBlock(child, addOptions)));
		}
		for (const choice of step.choices) {
			const target = stepById.get(choice.to);
			if (!target) continue;
			const label = sameTitle(choice.text, target.title) ? "→" : `→ ${target.title}`;
			result.push(
				new Paragraph({
					indent: { left: 360 },
					children: [
						new TextRun({ text: `${choice.text} ` }),
						new InternalHyperlink({
							anchor: bookmark(target.id),
							children: [new TextRun({ text: label })],
						}),
					],
				}),
			);
		}
	}
	return result;
};
