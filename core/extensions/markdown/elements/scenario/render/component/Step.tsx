import { cn } from "@core-ui/utils/cn";
import normalizeStepAttrs from "@ext/markdown/elements/scenario/model/normalizeStepAttrs";
import type { StepAttrs } from "@ext/markdown/elements/scenario/model/types";
import { useScenarioContext } from "@ext/markdown/elements/scenario/render/component/ScenarioContext";
import StepChoices from "@ext/markdown/elements/scenario/render/component/StepChoices";
import StepNumber from "@ext/markdown/elements/scenario/render/component/StepNumber";
import type { ReactElement, ReactNode } from "react";

export interface StepProps extends Partial<StepAttrs> {
	children?: ReactNode;
	isPrint?: boolean;
	/** The editor puts its own title and choices in the same places. */
	titleSlot?: ReactNode;
	choicesSlot?: ReactNode;
	/** The editor decides visibility and the number itself, as its steps live outside the scenario's React tree. */
	hidden?: boolean;
	number?: number;
	/** The editor outlines the step whose toolbar shows, so it is plain what the toolbar acts on. */
	active?: boolean;
}

/** The outline a selected block gets in the editor, for the part of a scenario whose toolbar shows. */
// The line style is an arbitrary property: the class merge drops a bare "outline" next to "outline-2".
export const focusOutline = "[outline-style:solid] outline-2 outline-offset-4 [outline-color:var(--color-focus)]";

const Step = (props: StepProps): ReactElement => {
	const { children, titleSlot, choicesSlot } = props;
	const step = normalizeStepAttrs(props as unknown as Record<string, unknown>);
	const context = useScenarioContext();
	const hidden = props.hidden ?? (!context.isPrint && context.current !== step.id);

	// On paper the step is a run of plain blocks, so the paginator splits it like any text, and its title is a
	// heading so the paginator keeps it with what follows.
	if (context.isPrint) {
		return (
			<>
				<h4 className="scenario-step-title" data-step-id={step.id} id={step.id || undefined}>
					{step.title}
				</h4>
				{children}
				<StepChoices step={step} />
			</>
		);
	}

	return (
		<div
			className={cn("scenario-step rounded-lg", hidden && "hidden", props.active && focusOutline)}
			data-step-id={step.id}
			id={step.id || undefined}
		>
			{/* The same distance as the answers keep from the text: mt-3 there, collapsing with the paragraph's own margin */}
			<div className="mb-3 flex items-center gap-2">
				<StepNumber current number={props.number ?? context.number} />
				<div className="min-w-0 flex-1">
					{titleSlot ?? (
						<div className="scenario-step-title text-lg font-semibold text-primary-fg">{step.title}</div>
					)}
				</div>
			</div>
			<div className="pl-7">
				<div className="scenario-step-content">{children}</div>
				{choicesSlot ?? <StepChoices step={step} />}
			</div>
		</div>
	);
};

export default Step;
