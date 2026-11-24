import { sameTitle } from "@ext/markdown/elements/scenario/logic/stepId";
import { TextOverflowTooltip } from "@ui-kit/Tooltip";
import type { ReactElement } from "react";

interface ChoiceTargetProps {
	text: string;
	targetTitle?: string;
	/** Paper has no tooltip: the name is printed whole. */
	isPrint?: boolean;
}

/**
 * Where a choice leads; when the step is named like the choice, the arrow alone says it. The answer is what the reader
 * picks, so it keeps its line and a long step name is cut instead.
 */
const ChoiceTarget = ({ text, targetTitle, isPrint }: ChoiceTargetProps): ReactElement => (
	<span className="scenario-choice-target ml-auto flex min-w-[30%] flex-1 justify-end gap-1 text-muted">
		{"→"}
		{targetTitle && !sameTitle(text, targetTitle) ? (
			isPrint ? (
				<span>{` ${targetTitle}`}</span>
			) : (
				<TextOverflowTooltip className="min-w-0">{` ${targetTitle}`}</TextOverflowTooltip>
			)
		) : null}
	</span>
);

export default ChoiceTarget;
