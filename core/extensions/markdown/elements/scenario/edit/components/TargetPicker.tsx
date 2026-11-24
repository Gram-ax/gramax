import { cn } from "@core-ui/utils/cn";
import t from "@ext/localization/locale/translate";
import { sameTitle } from "@ext/markdown/elements/scenario/logic/stepId";
import type { ScenarioChoice, StepAttrs } from "@ext/markdown/elements/scenario/model/types";
import { Command, CommandGroup, CommandInput, CommandItem, CommandList } from "@ui-kit/Command";
import { Icon } from "@ui-kit/Icon";
import { Popover, PopoverContent, PopoverTrigger } from "@ui-kit/Popover";
import { TextOverflowTooltip } from "@ui-kit/Tooltip";
import { type ReactElement, type ReactNode, useState } from "react";

interface TargetMenuProps {
	choice: ScenarioChoice;
	steps: StepAttrs[];
	onSelect: (stepId: string) => void;
	onCreate: (title: string) => void;
	onOpenChange?: (open: boolean) => void;
	/** What opens the menu: the warning of a choice without a step, or the button on the choice's toolbar. */
	children: ReactNode;
}

/** The steps a choice can lead to, searchable, with a new step named after the choice on top. */
export const TargetMenu = ({ choice, steps, onSelect, onCreate, onOpenChange, children }: TargetMenuProps) => {
	const [open, setOpen] = useState(false);
	const [query, setQuery] = useState("");
	const createTitle = (query.trim() || choice.text.trim()).slice(0, 200);
	// As in the other menus of Gramax that make a new item, creating comes first even with nothing typed yet
	const canCreate = !createTitle || !steps.some((step) => sameTitle(step.title, createTitle));

	const change = (value: boolean) => {
		setOpen(value);
		if (!value) setQuery("");
		onOpenChange?.(value);
	};

	return (
		<Popover onOpenChange={change} open={open}>
			<PopoverTrigger asChild>{children}</PopoverTrigger>
			<PopoverContent align="end" className="w-72 p-0">
				<Command>
					<CommandInput onValueChange={setQuery} placeholder={t("editor.scenario.find")} value={query} />
					<CommandList>
						{canCreate && (
							<CommandGroup>
								<CommandItem
									onSelect={() => {
										change(false);
										onCreate(createTitle);
									}}
									value={`create ${createTitle}`}
								>
									<Icon icon="plus" />
									{createTitle
										? `${t("editor.scenario.create-step")} «${createTitle}»`
										: t("editor.scenario.create-step")}
								</CommandItem>
							</CommandGroup>
						)}
						<CommandGroup>
							{steps.map((step) => (
								<CommandItem
									key={step.id}
									onSelect={() => {
										change(false);
										onSelect(step.id);
									}}
									value={`${step.title} ${step.id}`}
								>
									<TextOverflowTooltip className={cn(!step.title && "text-muted")}>
										{step.title || "—"}
									</TextOverflowTooltip>
									{step.id === choice.to && <Icon className="ml-auto" icon="check" />}
								</CommandItem>
							))}
						</CommandGroup>
					</CommandList>
				</Command>
			</PopoverContent>
		</Popover>
	);
};

interface TargetPickerProps extends Omit<TargetMenuProps, "children"> {
	/** Follow the choice as the reader would. */
	onFollow: () => void;
}

/**
 * Where a choice leads, at the end of its row. A click on it follows the choice, as on the portal; the step is changed
 * from the choice's toolbar. A choice that leads nowhere has nothing to follow and opens the steps at once.
 */
const TargetPicker = ({ choice, steps, onFollow, ...menu }: TargetPickerProps): ReactElement => {
	const target = steps.find((step) => step.id === choice.to);
	if (target)
		return (
			<button
				className="scenario-choice-target ml-auto shrink-0 rounded px-1 text-muted hover:text-primary-fg"
				data-qa="qa-scenario-choice-follow"
				onClick={onFollow}
				type="button"
			>
				{"→"}
				{sameTitle(choice.text, target.title) ? null : ` ${target.title}`}
			</button>
		);
	return (
		<TargetMenu choice={choice} steps={steps} {...menu}>
			<button
				className="scenario-choice-target ml-auto flex shrink-0 items-center gap-1 text-status-warning"
				data-qa="qa-scenario-choice-target"
				type="button"
			>
				{t("editor.scenario.choose-step")}
				<Icon icon="chevron-down" />
			</button>
		</TargetMenu>
	);
};

export default TargetPicker;
