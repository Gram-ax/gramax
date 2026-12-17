import { cn } from "@core-ui/utils/cn";
import { closestCenter, DndContext, type DragEndEvent, PointerSensor, useSensor, useSensors } from "@dnd-kit/core";
import { restrictToVerticalAxis } from "@dnd-kit/modifiers";
import { arrayMove, SortableContext, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import t from "@ext/localization/locale/translate";
import { useQuestionsStore } from "@ext/markdown/elements/question/render/logic/QuestionsProvider";
import type { StoredQuestion } from "@ext/markdown/elements/question/render/logic/QuestionsStore";
import { getRankingCount } from "@ext/quiz/logic/validateAnswers";
import { Icon } from "@ui-kit/Icon";
import { type KeyboardEvent, useEffect } from "react";
import { shallow } from "zustand/shallow";

type RankingItem = { id: string; title: string };

const toPositions = (items: RankingItem[]) => Object.fromEntries(items.map((item, index) => [item.id, index + 1]));

interface RankingRowProps {
	item: RankingItem;
	index: number;
	count: number;
	counted: boolean;
	disabled: boolean;
	isCorrect?: boolean;
	onMove: (from: number, to: number) => void;
}

const RankingRow = ({ item, index, count, counted, disabled, isCorrect, onMove }: RankingRowProps) => {
	const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
		id: item.id,
		disabled,
	});

	const onKeyDown = (event: KeyboardEvent<HTMLLIElement>) => {
		if (!event.altKey || (event.key !== "ArrowUp" && event.key !== "ArrowDown")) return;
		event.preventDefault();
		const to = event.key === "ArrowUp" ? index - 1 : index + 1;
		if (to >= 0 && to < count) onMove(index, to);
	};

	return (
		<li
			aria-label={counted ? `${index + 1}. ${item.title}` : item.title}
			className={cn(
				"m-0 flex items-center gap-2 rounded-lg border bg-secondary-bg p-0.5 px-2 leading-[1.8em] text-primary-fg shadow-soft-sm before:!hidden",
				counted ? "border-secondary-border" : "border-dashed border-secondary-border text-muted shadow-none",
				isCorrect === true && "border-status-success-secondary-border bg-status-success-bg",
				isCorrect === false && "border-status-error-secondary-border bg-status-error-bg",
				isDragging && "relative z-10 opacity-80",
			)}
			onKeyDown={onKeyDown}
			ref={setNodeRef}
			style={{ transform: CSS.Transform.toString(transform), transition }}
			tabIndex={disabled ? -1 : 0}
		>
			<span
				className={cn("touch-none text-muted", disabled ? "cursor-default" : "cursor-grab")}
				{...attributes}
				{...listeners}
				tabIndex={-1}
			>
				<Icon icon="grip-vertical" />
			</span>
			<span className="w-5 text-right tabular-nums text-muted">{counted ? `${index + 1}.` : ""}</span>
			<span className="flex-1">{item.title}</span>
		</li>
	);
};

const CorrectOrderNote = ({ question }: { question: StoredQuestion }) => {
	const correct = question.correctValues;
	if (question.isCorrected !== false || !correct) return null;
	const order = Object.values(question.answers)
		.filter((answer) => typeof correct[answer.id] === "number")
		.sort((a, b) => (correct[a.id] as number) - (correct[b.id] as number))
		.map((answer, index) => `${index + 1}. ${answer.title}`);
	return (
		<span className="text-sm text-status-success">
			{t("quiz.ranking.correct-order")}: {order.join(", ")}
		</span>
	);
};

const useRanking = (questionId: string) => {
	const { question, visibility, disabled, replaceSelectedAnswers } = useQuestionsStore(
		(store) => ({
			question: store.questions[questionId],
			visibility: store.visibility,
			disabled: store.state.type !== "answering",
			replaceSelectedAnswers: store.replaceSelectedAnswers,
		}),
		shallow,
	);
	const items = Object.values(question?.answers ?? {})
		.filter((answer) => visibility.answers.has(answer.id))
		.map((answer) => ({ id: answer.id, title: answer.title ?? "" }));
	const positions = (question?.selectedAnswers ?? {}) as Record<string, number>;
	const placed = items
		.filter((item) => typeof positions[item.id] === "number")
		.sort((a, b) => positions[a.id] - positions[b.id]);
	const max = getRankingCount(question ?? {}, items.length);
	const save = (next: RankingItem[]) => replaceSelectedAnswers(questionId, toPositions(next.slice(0, max)));
	const itemsKey = items.map((item) => item.id).join();

	// The shown order is the answer: it is saved after mount, since the docportal renders the question on the server first.
	// biome-ignore lint/correctness/useExhaustiveDependencies: saved once per set of options and on every new attempt
	useEffect(() => {
		if (disabled || placed.length || !items.length) return;
		save(items);
	}, [disabled, itemsKey]);

	return {
		question,
		disabled,
		max,
		ordered: [...placed, ...items.filter((item) => typeof positions[item.id] !== "number")],
		save,
	};
};

export const RankingQuestionInput = ({ questionId }: { questionId: string }) => {
	const { question, disabled, max, ordered, save } = useRanking(questionId);
	const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }));
	if (!question) return null;

	const move = (from: number, to: number) => save(arrayMove(ordered, from, to));
	const onDragEnd = ({ active, over }: DragEndEvent) => {
		if (!over || active.id === over.id) return;
		move(
			ordered.findIndex((item) => item.id === active.id),
			ordered.findIndex((item) => item.id === over.id),
		);
	};
	const correctValues = question.correctValues;

	return (
		<div className="flex flex-col gap-2">
			{max < ordered.length && (
				<span className="text-sm text-muted">{t("quiz.ranking.top", { count: String(max) })}</span>
			)}
			<DndContext
				collisionDetection={closestCenter}
				modifiers={[restrictToVerticalAxis]}
				onDragEnd={onDragEnd}
				sensors={sensors}
			>
				<SortableContext items={ordered.map((item) => item.id)} strategy={verticalListSortingStrategy}>
					<ol aria-label={question.title} className="!m-0 flex list-none flex-col gap-[0.75em] !p-0">
						{ordered.map((item, index) => (
							<RankingRow
								count={ordered.length}
								counted={index < max}
								disabled={disabled}
								index={index}
								isCorrect={
									correctValues && index < max ? correctValues[item.id] === index + 1 : undefined
								}
								item={item}
								key={item.id}
								onMove={move}
							/>
						))}
					</ol>
				</SortableContext>
			</DndContext>
			<CorrectOrderNote question={question} />
		</div>
	);
};
