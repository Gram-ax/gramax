import { cn } from "@core-ui/utils/cn";
import t from "@ext/localization/locale/translate";
import { getStepsById } from "@ext/markdown/elements/scenario/logic/scenarioGraph";
import type { StepAttrs } from "@ext/markdown/elements/scenario/model/types";
import ChoiceTarget from "@ext/markdown/elements/scenario/render/component/ChoiceTarget";
import { useScenarioContext } from "@ext/markdown/elements/scenario/render/component/ScenarioContext";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@ui-kit/Select";
import { Tooltip, TooltipContent, TooltipTrigger } from "@ui-kit/Tooltip";
import { type ReactElement, useMemo } from "react";

interface StepChoicesProps {
	step: StepAttrs;
}

export const choiceRowClassName =
	"scenario-choice flex w-full items-center gap-3 rounded-lg border border-secondary-border bg-primary-bg px-3 py-2 text-left text-primary-fg";

const StepChoices = ({ step }: StepChoicesProps): ReactElement => {
	const { steps, display, isPrint, onChoose } = useScenarioContext();
	const byId = useMemo(() => getStepsById(steps), [steps]);
	const choices = step.choices
		.map((choice, index) => ({ choice, index, target: byId.get(choice.to) }))
		.filter(({ target }) => target);

	// A step without answers ends the scenario; it says nothing more, the reader sees there is nowhere to go.
	if (!choices.length) return null;

	if (display === "list" && !isPrint) {
		return (
			<div
				className="scenario-choices mt-3 max-w-sm"
				contentEditable={false}
				data-search-ignore=""
				suppressContentEditableWarning
			>
				<Select onValueChange={(value) => onChoose?.(step.id, Number(value))} value="">
					<SelectTrigger>
						<SelectValue placeholder={t("editor.scenario.choose")} />
					</SelectTrigger>
					<SelectContent>
						{choices.map(({ choice, index, target }) => (
							<SelectItem key={index} value={String(index)}>
								<span className="flex w-full items-center gap-3">
									<span>{choice.text}</span>
									<ChoiceTarget targetTitle={target.title} text={choice.text} />
								</span>
							</SelectItem>
						))}
					</SelectContent>
				</Select>
			</div>
		);
	}

	return (
		<div
			className="scenario-choices mt-3 flex flex-col gap-2"
			contentEditable={false}
			data-search-ignore=""
			suppressContentEditableWarning
		>
			{choices.map(({ choice, index, target }) => {
				const content = (
					<>
						<span className="scenario-choice-text">{choice.text}</span>
						<ChoiceTarget isPrint={isPrint} targetTitle={target.title} text={choice.text} />
					</>
				);
				if (isPrint) {
					return (
						<a className={cn(choiceRowClassName, "no-underline")} href={`#${target.id}`} key={index}>
							{content}
						</a>
					);
				}
				const button = (
					<button
						className={cn(choiceRowClassName, "hover:bg-secondary-bg-hover")}
						data-qa="qa-scenario-choice"
						key={index}
						onClick={() => onChoose?.(step.id, index)}
						type="button"
					>
						{content}
					</button>
				);
				if (index > 8) return button;
				return (
					<Tooltip key={index}>
						<TooltipTrigger asChild>{button}</TooltipTrigger>
						<TooltipContent>{`${t("editor.scenario.key")} ${index + 1}`}</TooltipContent>
					</Tooltip>
				);
			})}
		</div>
	);
};

export default StepChoices;
