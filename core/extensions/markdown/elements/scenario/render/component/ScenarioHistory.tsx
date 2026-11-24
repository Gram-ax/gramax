import t from "@ext/localization/locale/translate";
import { type HistoryEntry, isJump } from "@ext/markdown/elements/scenario/logic/runner";
import { getStepsById } from "@ext/markdown/elements/scenario/logic/scenarioGraph";
import type { StepAttrs } from "@ext/markdown/elements/scenario/model/types";
import StepNumber from "@ext/markdown/elements/scenario/render/component/StepNumber";
import { scenarioChrome } from "@ext/markdown/elements/scenario/render/logic/scenarioChrome";
import { TextOverflowTooltip } from "@ui-kit/Tooltip";
import { type ReactElement, useMemo } from "react";

interface ScenarioHistoryProps {
	history: HistoryEntry[];
	steps: StepAttrs[];
	/** A click on a passed step returns to it. */
	onReturn: (position: number) => void;
}

/** The reader's path so far, numbered and joined by a line that goes on to the step on view below it. */
const ScenarioHistory = ({ history, steps, onReturn }: ScenarioHistoryProps): ReactElement => {
	const byId = useMemo(() => getStepsById(steps), [steps]);
	if (!history.length) return null;

	return (
		<div
			className="scenario-history relative mb-1 flex flex-col before:absolute before:-bottom-2 before:left-[9.5px] before:top-3 before:w-px before:bg-secondary-border"
			contentEditable={false}
			suppressContentEditableWarning
			{...scenarioChrome}
		>
			{history.map((entry, position) => {
				const step = byId.get(entry.stepId);
				const answer = isJump(entry) ? t("editor.scenario.jump") : (step?.choices[entry.choice]?.text ?? "");
				return (
					<button
						className="scenario-history-row -ml-1 flex w-full items-center gap-2 rounded-md py-1 pl-1 pr-2 text-left text-sm hover:bg-secondary-bg-hover"
						data-qa="qa-scenario-history-row"
						// biome-ignore lint/suspicious/noArrayIndexKey: a step can be passed twice in a loop; its place in the path is its identity
						key={`${position}-${entry.stepId}`}
						onClick={() => onReturn(position)}
						type="button"
					>
						<StepNumber number={position + 1} />
						<TextOverflowTooltip className="min-w-0">
							<span className="text-primary-fg">{step?.title}</span>
							<span className="text-muted">{` · ${answer}`}</span>
						</TextOverflowTooltip>
					</button>
				);
			})}
		</div>
	);
};

export default ScenarioHistory;
