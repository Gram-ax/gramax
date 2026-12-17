import type { AttemptSibling } from "@ext/enterprise/components/admin/settings/quiz/analytics/attemptSiblings";
import { SheetComponent } from "@ext/enterprise/components/admin/ui-kit/SheetComponent";
import t from "@ext/localization/locale/translate";
import { InlineError } from "@ui-kit/InlineError";
import { Loader } from "@ui-kit/Loader";
import { useState } from "react";
import { AttemptMeta } from "./AttemptMeta";
import { AttemptSwitcher } from "./AttemptSwitcher";
import { QuestionsList } from "./questions/QuestionsList";
import { useAttemptLoad } from "./useAttemptLoad";

export type AttemptRef = {
	id: number;
	userMail: string;
	userName?: string;
	title: string;
	isSurvey: boolean;
	passed?: boolean | null;
	attempts?: AttemptSibling[];
	flaggedQuestionIds?: ReadonlySet<string>;
};

interface AttemptContentProps {
	attempt: AttemptRef;
}

const AttemptContent = ({ attempt }: AttemptContentProps) => {
	const [currentId, setCurrentId] = useState(attempt.id);
	const { state, reload } = useAttemptLoad(currentId);
	const siblings = attempt.attempts ?? [];

	const distinctUserName =
		attempt.userName?.trim() && attempt.userName.trim().toLowerCase() !== attempt.userMail.trim().toLowerCase()
			? attempt.userName.trim()
			: "";

	return (
		<>
			<div className="flex flex-wrap items-start justify-between gap-3">
				<h4 className="text-xl font-medium">{attempt.title}</h4>
				{siblings.length > 1 && (
					<AttemptSwitcher attempts={siblings} onChange={setCurrentId} value={currentId} />
				)}
			</div>
			{distinctUserName && attempt.userMail && <div className="text-sm text-muted">{attempt.userMail}</div>}
			<AttemptMeta
				current={state.status === "ready" ? state.data : undefined}
				sibling={siblings.find((item) => item.id === currentId)}
				siblingCount={siblings.length}
			/>
			{state.status === "loading" && <Loader size="xl">{t("loading")}</Loader>}
			{state.status === "error" && (
				<InlineError
					action={{ text: t("try-again"), onClick: reload }}
					title={t("enterprise.admin.quiz.dashboard.load-error")}
				/>
			)}
			{state.status === "ready" && (
				<QuestionsList
					data={state.data}
					flaggedQuestionIds={attempt.flaggedQuestionIds}
					passed={state.data.timedOut ? null : state.data.successful}
					scored={!attempt.isSurvey}
				/>
			)}
		</>
	);
};

interface AttemptSheetProps {
	attempt: AttemptRef | null;
	onClose: () => void;
}

export const AttemptSheet = ({ attempt, onClose }: AttemptSheetProps) => (
	<SheetComponent
		isOpen={attempt !== null}
		onOpenChange={(value) => {
			if (!value) onClose();
		}}
		sheetContent={attempt && <AttemptContent attempt={attempt} key={attempt.id} />}
		showCloseButton
		title={attempt ? attempt.userName || attempt.userMail : undefined}
	/>
);
