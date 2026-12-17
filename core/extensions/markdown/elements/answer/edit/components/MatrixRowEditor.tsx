import { TooltipIconButton } from "@components/Atoms/TooltipIconButton";
import t from "@ext/localization/locale/translate";
import { useParentQuestion } from "@ext/markdown/elements/answer/edit/logic/useParentQuestion";
import { AnswerConditionSummary } from "@ext/markdown/elements/question/edit/components/ConditionBadge";
import { AnswerConditionButton } from "@ext/markdown/elements/question/edit/components/ConditionPopover";
import type { MatrixColumn } from "@ext/markdown/elements/question/types";
import { useIsSurvey } from "@ext/quiz/hooks/useIsSurvey";
import { NodeViewContent, type NodeViewProps } from "@tiptap/react";
import { ActionReveal } from "@ui-kit/Animate";
import { Checkbox } from "@ui-kit/Checkbox";
import { RadioGroup, RadioGroupItem } from "@ui-kit/RadioGroup";
import { useState } from "react";

export const MATRIX_CELL_CLASS = "flex w-24 shrink-0 justify-center";

const toggleColumn = (current: string | null, columnId: string, multiple: boolean) => {
	if (!multiple) return current === columnId ? null : columnId;
	const set = new Set((current ?? "").split(",").filter(Boolean));
	if (set.has(columnId)) set.delete(columnId);
	else set.add(columnId);
	return set.size ? [...set].join(",") : null;
};

interface CorrectCellsProps {
	columns: MatrixColumn[];
	correct: Set<string>;
	multiple: boolean;
	disabled: boolean;
	onToggle: (columnId: string) => void;
}

const CorrectCells = ({ columns, correct, multiple, disabled, onToggle }: CorrectCellsProps) => {
	const cells = columns.map((column) => {
		const label = `${t("editor.question.matrix.mark-correct")}: ${column.title}`;
		const checked = !disabled && correct.has(column.id);
		return (
			<span className={MATRIX_CELL_CLASS} contentEditable={false} key={column.id}>
				{multiple ? (
					<Checkbox
						aria-label={label}
						checked={checked}
						disabled={disabled}
						onCheckedChange={() => onToggle(column.id)}
					/>
				) : (
					<RadioGroupItem
						aria-label={label}
						disabled={disabled}
						onClick={() => onToggle(column.id)}
						value={column.id}
					/>
				)}
			</span>
		);
	});
	if (multiple) return <>{cells}</>;
	const value = disabled ? "" : ([...correct][0] ?? "");
	return (
		<RadioGroup className="contents" value={value}>
			{cells}
		</RadioGroup>
	);
};

export const MatrixRowEditor = ({ node, editor, getPos, updateAttributes, deleteNode }: NodeViewProps) => {
	const isSurvey = useIsSurvey();
	const [conditionOpen, setConditionOpen] = useState(false);
	const question = useParentQuestion(editor, getPos, (parent) => ({
		columns: (parent.attrs.columns ?? []) as MatrixColumn[],
		multiple: !!parent.attrs.multiple,
	}));
	const columns = question?.columns ?? [];
	const correct = new Set(((node.attrs.correctColumn as string | null) ?? "").split(",").filter(Boolean));
	const hasCondition = !!node.attrs.showIf?.length;

	return (
		<div className="group flex flex-col border-t border-secondary-border py-1">
			<div className="flex items-center gap-2">
				<NodeViewContent className="min-w-32 flex-1 [&_p]:break-words [&_p.is-empty::before]:whitespace-nowrap [&>div>:last-of-type]:mb-0" />
				<CorrectCells
					columns={columns}
					correct={correct}
					disabled={isSurvey}
					multiple={!!question?.multiple}
					onToggle={(columnId) =>
						updateAttributes({
							correctColumn: toggleColumn(node.attrs.correctColumn, columnId, !!question?.multiple),
						})
					}
				/>
				<span className="flex w-[3.25rem] shrink-0 justify-end" contentEditable={false}>
					<ActionReveal
						contentClassName="items-center gap-0.5"
						isVisible={conditionOpen || hasCondition}
						revealOnGroupInteraction
						width="3.125rem"
					>
						<AnswerConditionButton
							editor={editor}
							getPos={getPos}
							onOpenChange={setConditionOpen}
							showIf={node.attrs.showIf}
						/>
						<TooltipIconButton
							className="size-6 shrink-0 p-0"
							icon="trash"
							onClick={deleteNode}
							size="sm"
							tooltip={t("delete")}
							variant="text"
						/>
					</ActionReveal>
				</span>
			</div>
			<AnswerConditionSummary editor={editor} getPos={getPos} showIf={node.attrs.showIf} />
		</div>
	);
};
