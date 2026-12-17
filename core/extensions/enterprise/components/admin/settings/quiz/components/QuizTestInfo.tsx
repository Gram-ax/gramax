import type { Table } from "@ui-kit/DataTable";
import { memo, useMemo } from "react";
import type { SiblingsOf } from "../analytics/attemptSiblings";
import type { QuizTest } from "../types/QuizComponentTypes";
import { type AttemptRef, AttemptSheet } from "./attempt/AttemptSheet";

interface TestInfoProps {
	table: Table<QuizTest>;
	nameOf?: (mail: string) => string;
	siblingsOf?: SiblingsOf;
	flaggedQuestionIds?: ReadonlySet<string>;
	isOpen: boolean;
	onClose: () => void;
}

export const TestInfo = memo(
	({ table: parentTable, nameOf, isOpen, onClose, siblingsOf, flaggedQuestionIds }: TestInfoProps) => {
		const attempt = useMemo<AttemptRef | null>(() => {
			if (!parentTable || !isOpen) return null;
			const row = parentTable.getSelectedRowModel().rows[0]?.original;
			return row
				? {
						id: row.id,
						userMail: row.user_mail.trim(),
						userName: nameOf?.(row.user_mail) || undefined,
						title: row.test_title,
						isSurvey: row.test_mode === "survey",
						passed: row.successful,
						attempts: siblingsOf?.(row.user_mail),
						flaggedQuestionIds,
					}
				: null;
		}, [parentTable, nameOf, isOpen, siblingsOf, flaggedQuestionIds]);

		return <AttemptSheet attempt={attempt} onClose={onClose} />;
	},
);
