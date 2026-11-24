import { uniqueStepId } from "@ext/markdown/elements/scenario/logic/stepId";
import normalizeStepAttrs from "@ext/markdown/elements/scenario/model/normalizeStepAttrs";
import { Fragment, type Node as ProsemirrorNode, Slice } from "@tiptap/pm/model";

const stepIdsOf = (doc: ProsemirrorNode): Set<string> => {
	const ids = new Set<string>();
	doc.descendants((node) => {
		if (node.type.name === "step" && node.attrs.id) ids.add(node.attrs.id);
		return true;
	});
	return ids;
};

/** A scenario whose step ids the article already has: its steps get new ids and its answers follow them. */
const renameScenario = (scenario: ProsemirrorNode, taken: Set<string>): ProsemirrorNode => {
	const steps: ProsemirrorNode[] = [];
	scenario.forEach((step) => steps.push(step));
	if (!steps.some((step) => taken.has(step.attrs.id))) {
		for (const step of steps) if (step.attrs.id) taken.add(step.attrs.id);
		return scenario;
	}
	const renamed = new Map<string, string>();
	for (const step of steps) {
		const id = uniqueStepId(step.attrs.title, taken);
		taken.add(id);
		if (!renamed.has(step.attrs.id)) renamed.set(step.attrs.id, id);
	}
	return scenario.copy(
		Fragment.from(
			steps.map((step) => {
				const { choices } = normalizeStepAttrs(step.attrs);
				return step.type.create(
					{
						...step.attrs,
						id: renamed.get(step.attrs.id),
						choices: choices.map((choice) => ({ ...choice, to: renamed.get(choice.to) ?? choice.to })),
					},
					step.content,
					step.marks,
				);
			}),
		),
	);
};

const renameIn = (fragment: Fragment, taken: Set<string>): Fragment => {
	const nodes: ProsemirrorNode[] = [];
	fragment.forEach((node) => {
		const inner = node.isLeaf ? node : node.copy(renameIn(node.content, taken));
		nodes.push(inner.type.name === "scenario" ? renameScenario(inner, taken) : inner);
	});
	return Fragment.from(nodes);
};

/**
 * A copy of a scenario pasted into the article where it came from would share the step ids of the original: links,
 * the check and the export could not tell the two apart. A cut and paste moves it, and the ids are free again.
 */
const renamePastedSteps = (slice: Slice, doc: ProsemirrorNode): Slice =>
	new Slice(renameIn(slice.content, stepIdsOf(doc)), slice.openStart, slice.openEnd);

export default renamePastedSteps;
