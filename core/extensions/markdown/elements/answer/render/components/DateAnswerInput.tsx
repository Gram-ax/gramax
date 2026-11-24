import DateUtils from "@core-ui/utils/dateUtils";
import t from "@ext/localization/locale/translate";
import { useQuestionsStore } from "@ext/markdown/elements/question/render/logic/QuestionsProvider";
import { fromIsoDate, isIsoDate, parseIsoDateRange, toIsoDate, toIsoDateRange } from "@ext/quiz/logic/isoDate";
import { CalendarScroll, type DateRange } from "@ui-kit/CalendarScroll";
import { Icon } from "@ui-kit/Icon";
import { Popover, PopoverContent, PopoverTriggerButton } from "@ui-kit/Popover";
import { type ReactNode, useState } from "react";
import { shallow } from "zustand/shallow";

interface AnswerInputProps {
	questionId: string;
	answerId: string;
}

type DraftRange = DateRange;

const parseIsoDate = (value: unknown): Date | undefined => (isIsoDate(value) ? fromIsoDate(value) : undefined);

const useDateAnswer = (questionId: string, answerId: string) => {
	const { value, disabled, replaceSelectedAnswers } = useQuestionsStore(
		(store) => ({
			value: store.questions[questionId]?.selectedAnswers[answerId],
			disabled: store.state.type !== "answering",
			replaceSelectedAnswers: store.replaceSelectedAnswers,
		}),
		shallow,
	);
	const save = (next: string) => replaceSelectedAnswers(questionId, { [answerId]: next });
	return { value, disabled, save };
};

const DatePopover = ({
	label,
	disabled,
	onOpenChange,
	open,
	children,
}: {
	label: string;
	disabled: boolean;
	open: boolean;
	onOpenChange: (open: boolean) => void;
	children: ReactNode;
}) => (
	<Popover modal={false} onOpenChange={(next) => !disabled && onOpenChange(next)} open={open}>
		<PopoverTriggerButton
			className="w-full justify-start pr-2.5 pl-3 py-1.5 font-normal"
			containerClassName="w-full justify-start"
			disabled={disabled}
			variant="outline"
		>
			<Icon icon="calendar" />
			{label}
			<Icon className="ml-auto text-muted" icon="chevron-down" />
		</PopoverTriggerButton>
		<PopoverContent className="w-auto p-0">{children}</PopoverContent>
	</Popover>
);

const SingleDateInput = ({ questionId, answerId }: AnswerInputProps) => {
	const { value, disabled, save } = useDateAnswer(questionId, answerId);
	const [open, setOpen] = useState(false);
	const selected = parseIsoDate(value);

	return (
		<DatePopover
			disabled={disabled}
			label={selected ? DateUtils.formatDate(selected) : t("quiz.date.placeholder")}
			onOpenChange={setOpen}
			open={open}
		>
			<CalendarScroll
				className="border-0 shadow-none bg-transparent"
				defaultMonth={selected}
				mode="single"
				onSelect={(date) => {
					save(toIsoDate(date));
					setOpen(false);
				}}
				required
				selected={selected}
			/>
		</DatePopover>
	);
};

const formatRangeLabel = (range: DraftRange | undefined): string => {
	if (!range?.from) return t("quiz.date.range-placeholder");
	const to = range.to ? DateUtils.formatDate(range.to) : "…";
	return `${DateUtils.formatDate(range.from)} — ${to}`;
};

/** react-day-picker completes a range on the first click (`from` = `to`), so the range is built from the clicked days. */
export const pickRangeDay = (current: DraftRange | undefined, day: Date): DraftRange => {
	if (!current?.from || current.to) return { from: day };
	return day < current.from ? { from: day, to: current.from } : { from: current.from, to: day };
};

const DateRangeInput = ({ questionId, answerId }: AnswerInputProps) => {
	const { value, disabled, save } = useDateAnswer(questionId, answerId);
	const [open, setOpen] = useState(false);
	const [draft, setDraft] = useState<DraftRange>();
	const selected = draft ?? parseIsoDateRange(value);

	const select = (_: unknown, day: Date) => {
		const next = pickRangeDay(draft, day);
		setDraft(next);
		if (next.from && next.to) save(toIsoDateRange(next.from, next.to));
	};

	return (
		<DatePopover
			disabled={disabled}
			label={formatRangeLabel(selected)}
			onOpenChange={(next) => {
				setOpen(next);
				if (!next) setDraft(undefined);
			}}
			open={open}
		>
			<CalendarScroll
				className="border-0 shadow-none bg-transparent"
				defaultMonth={selected?.from}
				mode="range"
				onSelect={select}
				selected={selected?.from ? { from: selected.from, to: selected.to } : undefined}
			/>
		</DatePopover>
	);
};

export const DateAnswerInput = ({ questionId, answerId }: AnswerInputProps) => {
	const range = useQuestionsStore((store) => !!store.questions[questionId]?.range);
	return range ? (
		<DateRangeInput answerId={answerId} questionId={questionId} />
	) : (
		<SingleDateInput answerId={answerId} questionId={questionId} />
	);
};
