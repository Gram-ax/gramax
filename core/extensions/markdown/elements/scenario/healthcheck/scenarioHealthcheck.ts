import type { ArticleHealthcheck } from "@ext/healthcheck/logic/articleHealthchecks";
import t from "@ext/localization/locale/translate";
import getScenarioErrors from "@ext/markdown/elements/scenario/logic/scenarioErrors";
import normalizeStepAttrs from "@ext/markdown/elements/scenario/model/normalizeStepAttrs";
import type { JSONContent } from "@tiptap/core";

const collectNodes = (node: JSONContent, type: string, found: JSONContent[] = []): JSONContent[] => {
	if (!node) return found;
	if (node.type === type) found.push(node);
	for (const child of node.content ?? []) collectNodes(child, type, found);
	return found;
};

const stepsOf = (scenario: JSONContent) =>
	(scenario.content ?? []).filter((child) => child.type === "step").map((child) => normalizeStepAttrs(child.attrs));

const scenarioHealthcheck = {
	group: { type: "scenarios" as const, title: "incorrects-scenarios", message: "Scenario error" },
	check: (editTree) =>
		collectNodes(editTree, "scenario").flatMap((scenario) => {
			const steps = stepsOf(scenario);
			return getScenarioErrors(steps).map((error) => {
				const step = steps[error.stepIndex];
				const stepName = step.title.trim() || step.id || "—";
				const choice = error.choiceIndex === undefined ? undefined : step.choices[error.choiceIndex];
				return {
					value: choice ? `${stepName} → ${choice.text.trim() || "—"}` : stepName,
					hint: t(`editor.scenario.errors.${error.code}`),
				};
			});
		}),
	anchors: (editTree) =>
		collectNodes(editTree, "step")
			.map((step) => normalizeStepAttrs(step.attrs).id)
			.filter(Boolean),
} satisfies ArticleHealthcheck;

export default scenarioHealthcheck;
