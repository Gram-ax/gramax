import { TooltipIconButton } from "@components/Atoms/TooltipIconButton";
import generateUniqueID from "@core/utils/generateUniqueID";
import { cn } from "@core-ui/utils/cn";
import t from "@ext/localization/locale/translate";
import { MATRIX_CELL_CLASS } from "@ext/markdown/elements/answer/edit/components/MatrixRowEditor";
import { useParentQuestion } from "@ext/markdown/elements/answer/edit/logic/useParentQuestion";
import { InlineValueInput } from "@ext/markdown/elements/question/edit/components/inputEditors/InlineValueInput";
import { getLikertColumns } from "@ext/markdown/elements/question/logic/matrixColumns";
import type { MatrixColumn } from "@ext/markdown/elements/question/types";
import type { ReactWidgetDecorationProps } from "@tiptap/react";

export const MatrixHeaderWidget = ({ editor, getPos }: ReactWidgetDecorationProps) => {
	const columns =
		useParentQuestion(editor, getPos, (question) => (question.attrs.columns ?? []) as MatrixColumn[]) ?? [];

	const save = (next: MatrixColumn[]) => {
		const pos = getPos();
		if (!editor || editor.isDestroyed || pos === undefined) return;
		const questionPos = editor.state.doc.resolve(pos).before();
		editor.chain().setQuestionSettings({ columns: next }, questionPos).run();
	};

	const rename = (id: string, title: string) =>
		save(columns.map((column) => (column.id === id ? { ...column, title: title.trim() } : column)));

	return (
		<div className="flex items-end gap-2 pb-1 text-sm" contentEditable={false}>
			<span className="min-w-32 flex-1" />
			{columns.map((column) => (
				<span className={`${MATRIX_CELL_CLASS} group/column relative`} key={column.id}>
					<InlineValueInput
						className={cn("text-center", columns.length > 1 && "pr-4")}
						label={t("editor.question.matrix.column")}
						onCommit={(title) => rename(column.id, title)}
						placeholder={t("editor.question.matrix.column")}
						value={column.title}
						wrap
					/>
					{columns.length > 1 && (
						<TooltipIconButton
							className="absolute right-0.5 top-1/2 size-4 -translate-y-1/2 p-0 opacity-0 group-hover/column:opacity-100 focus:opacity-100"
							icon="x"
							onClick={() => save(columns.filter((item) => item.id !== column.id))}
							size="sm"
							tooltip={t("editor.question.matrix.delete-column")}
							variant="text"
						/>
					)}
				</span>
			))}
			<span className="flex w-[3.25rem] shrink-0 items-center justify-end gap-0.5">
				<TooltipIconButton
					className="size-6 shrink-0 p-0"
					icon="list-restart"
					onClick={() => save(getLikertColumns())}
					size="sm"
					tooltip={t("editor.question.matrix.likert-preset")}
					variant="text"
				/>
				<TooltipIconButton
					className="size-6 shrink-0 p-0"
					icon="plus"
					onClick={() => save([...columns, { id: generateUniqueID(), title: "" }])}
					size="sm"
					tooltip={t("editor.question.matrix.add-column")}
					variant="text"
				/>
			</span>
		</div>
	);
};
