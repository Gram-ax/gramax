import { GroupHeader } from "@ext/navigation/article/render/GroupHeader";
import { tocLinkStyles } from "@ext/navigation/article/render/TocLink";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@ui-kit/Collapsible";
import { Icon } from "@ui-kit/Icon";
import { ScrollShadowContainer } from "@ui-kit/ScrollShadowContainer";
import { TextOverflowTooltip, Tooltip, TooltipContent, TooltipTrigger } from "@ui-kit/Tooltip";
import { type ReactNode, useState } from "react";

// Same inset as the article ToC, which RightNavigation passes to TableOfContents.
export const quizListContainerClassName = "px-3";
export const quizListClassName = "!mt-0 !mb-0 !pl-5 !-ml-5 list-none";
export const quizListItemClassName = "!mb-0 !leading-none";

export interface QuizQuestionsGroupProps {
	title: string;
	counter: string;
	counterTooltip: string;
	action?: ReactNode;
	children: ReactNode;
}

export const QuizQuestionsGroup = ({ title, counter, counterTooltip, action, children }: QuizQuestionsGroupProps) => {
	const [open, setOpen] = useState(true);

	return (
		<Collapsible
			className="grid min-h-0 grid-cols-[minmax(0,1fr)] grid-rows-[auto_minmax(0,1fr)]"
			onOpenChange={setOpen}
			open={open}
		>
			<GroupHeader className="flex items-center uppercase">
				<CollapsibleTrigger className="flex w-full items-center gap-2 uppercase opacity-70">
					<Icon className="size-4" icon="list-checks" />
					<span>{title}</span>
					<Icon className="size-3.5" icon={open ? "chevron-down" : "chevron-right"} />
				</CollapsibleTrigger>
				<Tooltip>
					<TooltipTrigger asChild>
						<span className="ml-auto pr-3 normal-case opacity-70">{counter}</span>
					</TooltipTrigger>
					<TooltipContent>{counterTooltip}</TooltipContent>
				</Tooltip>
				{action}
			</GroupHeader>
			<CollapsibleContent className="grid min-h-0 grid-cols-[minmax(0,1fr)] grid-rows-[minmax(0,1fr)]">
				<ScrollShadowContainer className={`min-h-0 overflow-y-auto ${quizListContainerClassName}`}>
					<ul className={quizListClassName}>{children}</ul>
				</ScrollShadowContainer>
			</CollapsibleContent>
		</Collapsible>
	);
};

export interface QuizQuestionRowProps {
	title: string;
	required: boolean;
	active?: boolean;
	result?: ReactNode;
	onSelect: () => void;
}

export const QuizQuestionRow = ({ title, required, active, result, onSelect }: QuizQuestionRowProps) => (
	<li className={quizListItemClassName}>
		<button className={tocLinkStyles({ active, className: "gap-0.5 text-left" })} onClick={onSelect} type="button">
			<TextOverflowTooltip>{title}</TextOverflowTooltip>
			{required && <span className="shrink-0 text-status-error">*</span>}
			{result}
		</button>
	</li>
);
