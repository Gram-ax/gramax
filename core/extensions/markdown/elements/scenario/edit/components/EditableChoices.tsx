import { cn } from "@core-ui/utils/cn";
import t from "@ext/localization/locale/translate";
import ChoiceActions from "@ext/markdown/elements/scenario/edit/components/ChoiceActions";
import DraftInput from "@ext/markdown/elements/scenario/edit/components/DraftInput";
import TargetPicker from "@ext/markdown/elements/scenario/edit/components/TargetPicker";
import type { ScenarioChoice, ScenarioDisplay, StepAttrs } from "@ext/markdown/elements/scenario/model/types";
import { focusOutline } from "@ext/markdown/elements/scenario/render/component/Step";
import { choiceRowClassName } from "@ext/markdown/elements/scenario/render/component/StepChoices";
import { ButtonBase } from "@ui-kit/Button";
import { Icon } from "@ui-kit/Icon";
import { type ReactElement, useEffect, useRef, useState } from "react";

interface EditableChoicesProps {
	step: StepAttrs;
	/** How the reader picks answers, set for the whole scenario. */
	display: ScenarioDisplay;
	steps: StepAttrs[];
	onChange: (choices: ScenarioChoice[]) => void;
	onCreateStep: (choiceIndex: number, title: string) => void;
	onFollow: (choiceIndex: number) => void;
}

/** The choices of a step as the reader sees them, with the text editable in place and its own toolbar over the one edited. */
const EditableChoices = ({
	step,
	steps,
	display,
	onChange,
	onCreateStep,
	onFollow,
}: EditableChoicesProps): ReactElement => {
	const { choices } = step;
	const inputs = useRef<HTMLInputElement[]>([]);
	const [focusIndex, setFocusIndex] = useState<number>(null);
	const [listOpen, setListOpen] = useState(false);
	// The answer whose toolbar shows: it has the cursor, or its menu of steps is open and holds the focus.
	const [activeIndex, setActiveIndex] = useState<number>(null);
	const [menuOpen, setMenuOpen] = useState(false);

	useEffect(() => {
		if (focusIndex === null) return;
		inputs.current[focusIndex]?.focus();
		setFocusIndex(null);
	}, [focusIndex]);

	const update = (index: number, change: Partial<ScenarioChoice>) =>
		onChange(choices.map((choice, i) => (i === index ? { ...choice, ...change } : choice)));
	const insertAfter = (index: number) => {
		onChange([...choices.slice(0, index + 1), { text: "", to: "" }, ...choices.slice(index + 1)]);
		setFocusIndex(index + 1);
	};
	const remove = (index: number) => {
		onChange(choices.filter((_, i) => i !== index));
		setFocusIndex(index > 0 ? index - 1 : null);
	};

	const rows = (
		<div className="flex flex-col gap-2">
			{choices.map((choice, index) => (
				<ButtonBase
					asChild
					className={cn(
						choiceRowClassName,
						// The answer's toolbar stands above the row, and its text is typed in place.
						"group/choice relative cursor-text select-auto overflow-visible",
						activeIndex === index && focusOutline,
					)}
					data-qa="qa-scenario-choice"
					// biome-ignore lint/suspicious/noArrayIndexKey: a choice has no identity but its place; the row is fully controlled by the choice
					key={index}
					size="md"
					variant="outline"
				>
					<div
						// Focus events come up from portals too, such as the menu of steps: only the row's own count.
						onBlur={(event) => {
							if (!event.currentTarget.contains(event.target)) return;
							if (!menuOpen && !event.currentTarget.contains(event.relatedTarget as Node))
								setActiveIndex(null);
						}}
						onFocus={(event) => {
							if (event.currentTarget.contains(event.target)) setActiveIndex(index);
						}}
					>
						{activeIndex === index && (
							<ChoiceActions
								choice={choice}
								onCreate={(title) => onCreateStep(index, title)}
								onDelete={() => {
									setActiveIndex(null);
									remove(index);
								}}
								onMenuOpenChange={(open) => {
									setMenuOpen(open);
									if (!open) inputs.current[index]?.focus();
								}}
								onSelect={(to) => update(index, { to })}
								steps={steps}
							/>
						)}
						<DraftInput
							className="scenario-choice-text min-w-0 flex-1 bg-transparent text-primary-fg outline-hidden placeholder:text-muted"
							data-qa="qa-scenario-choice-text"
							onKeyDown={(event) => {
								if (event.key === "Enter") {
									event.preventDefault();
									insertAfter(index);
								} else if (event.key === "Backspace" && !choice.text) {
									event.preventDefault();
									remove(index);
								}
							}}
							onValueChange={(text) => update(index, { text })}
							placeholder={t("editor.scenario.choice-text")}
							ref={(element) => {
								inputs.current[index] = element;
							}}
							value={choice.text}
						/>
						<TargetPicker
							choice={choice}
							onCreate={(title) => onCreateStep(index, title)}
							onFollow={() => onFollow(index)}
							onSelect={(to) => update(index, { to })}
							steps={steps}
						/>
					</div>
				</ButtonBase>
			))}
			<button
				className={cn(
					"scenario-add-choice flex items-center gap-1 self-start text-sm text-muted transition-opacity hover:text-primary-fg",
					choices.length &&
						"opacity-0 group-hover/choices:opacity-100 group-focus-within/choices:opacity-100",
				)}
				data-qa="qa-scenario-add-choice"
				onClick={() => insertAfter(choices.length - 1)}
				type="button"
			>
				<Icon icon="plus" />
				{t("editor.scenario.add-choice")}
			</button>
		</div>
	);

	return (
		<div
			className="scenario-choices group/choices mt-3"
			contentEditable={false}
			data-qa="qa-scenario-choices"
			data-search-ignore=""
			suppressContentEditableWarning
		>
			{display === "list" ? (
				<div className="max-w-sm">
					<button
						className="flex h-9 w-full items-center justify-between rounded-md border border-secondary-border bg-primary-bg px-3 text-sm text-muted"
						data-qa="qa-scenario-list-trigger"
						onClick={() => setListOpen((open) => !open)}
						type="button"
					>
						{t("editor.scenario.choose")}
						<Icon icon={listOpen ? "chevron-up" : "chevron-down"} />
					</button>
					{listOpen && (
						<div className="mt-1 rounded-lg border border-secondary-border p-2 shadow-md">{rows}</div>
					)}
				</div>
			) : (
				rows
			)}
		</div>
	);
};

export default EditableChoices;
