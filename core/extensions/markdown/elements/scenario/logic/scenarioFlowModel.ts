import type {
	FlowchartEdge,
	FlowchartModel,
	FlowchartNode,
} from "@ext/markdown/elements/diagrams/diagrams/mermaid/flowchart/getFlowchartModel";
import { getStepsById } from "@ext/markdown/elements/scenario/logic/scenarioGraph";
import type { StepAttrs } from "@ext/markdown/elements/scenario/model/types";

export const MISSING_PREFIX = "?missing:";
const MAX_ANSWER = 34;

const short = (text: string) => (text.length > MAX_ANSWER ? `${text.slice(0, MAX_ANSWER - 1).trimEnd()}…` : text);

export interface ScenarioFlowOptions {
	current: string;
	passed: Set<string>;
	/** Choices that were followed, as `from→to`. */
	followed: Set<string>;
	errorSteps?: Set<string>;
	showMissing?: boolean;
}

/** A scenario as a flowchart: a step is a node, its answers are the labels of the lines out of it. */
const scenarioFlowModel = (steps: StepAttrs[], options: ScenarioFlowOptions): FlowchartModel => {
	const { current, passed, followed, errorSteps, showMissing } = options;
	const byId = getStepsById(steps);
	const nodes: FlowchartNode[] = [];
	const edges: FlowchartEdge[] = [];

	for (const step of byId.values()) {
		const isCurrent = step.id === current;
		nodes.push({
			id: step.id,
			shape: "round",
			label: [[{ text: step.title || "—", bold: isCurrent }]],
			paint: isCurrent
				? { accent: true }
				: passed.has(step.id)
					? { tone: "blue" }
					: errorSteps?.has(step.id)
						? { tone: "orange", dashed: true }
						: undefined,
		});
	}

	for (const step of byId.values()) {
		const byTarget = new Map<string, string[]>();
		step.choices.forEach((choice, index) => {
			let target = choice.to && byId.has(choice.to) ? choice.to : "";
			if (!target) {
				if (!showMissing) return;
				target = `${MISSING_PREFIX}${step.id}:${index}`;
				nodes.push({
					id: target,
					shape: "circle",
					label: [[{ text: "?" }]],
					paint: { tone: "orange", dashed: true },
				});
			}
			byTarget.set(target, [...(byTarget.get(target) ?? []), choice.text || "—"]);
		});
		for (const [to, answers] of byTarget) {
			const isFollowed = followed.has(`${step.id}→${to}`);
			edges.push({
				from: step.id,
				to,
				label: answers.map((answer) => [{ text: short(answer), small: true }]),
				start: "none",
				end: "arrow",
				stroke: to.startsWith(MISSING_PREFIX) ? "dotted" : "normal",
				thick: isFollowed,
				minlen: 1,
				tone: isFollowed ? "blue" : undefined,
			});
		}
	}

	return { direction: "TB", nodes, clusters: [], edges };
};

export default scenarioFlowModel;
