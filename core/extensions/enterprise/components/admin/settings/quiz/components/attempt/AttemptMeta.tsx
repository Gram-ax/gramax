import Date from "@components/Atoms/Date";
import type { AttemptSibling } from "@ext/enterprise/components/admin/settings/quiz/analytics/attemptSiblings";
import t from "@ext/localization/locale/translate";
import { Fragment, type ReactNode } from "react";
import { attemptDuration, formatDuration } from "../../analytics/attemptDuration";
import type { QuizAttemptData } from "../../types/QuizComponentTypes";

interface AttemptMetaProps {
	current: Pick<QuizAttemptData, "createdAt" | "startedAt" | "timedOut"> | undefined;
	sibling: AttemptSibling | undefined;
	siblingCount: number;
}

export const AttemptMeta = ({ current, sibling, siblingCount }: AttemptMetaProps) => {
	if (!current) return null;
	const parts: { key: string; node: ReactNode }[] = [
		{
			key: "sent",
			node: (
				<>
					{t("enterprise.admin.quiz.test-info.sent")}{" "}
					{current.createdAt ? <Date date={current.createdAt} /> : "—"}
				</>
			),
		},
		{
			key: "duration",
			node: (
				<>
					{t("enterprise.admin.quiz.duration")}: {formatDuration(attemptDuration(current))}
				</>
			),
		},
	];
	if (current.timedOut) parts.push({ key: "timeout", node: t("enterprise.admin.quiz.timed-out") });
	if (sibling)
		parts.push({
			key: "version",
			node: t("enterprise.admin.quiz.test-info.article-version", { n: sibling.versionNumber }),
		});
	if (sibling && siblingCount > 1)
		parts.push({
			key: "attempt",
			node: t("enterprise.admin.quiz.test-info.attempt-of", { k: sibling.no, n: sibling.of }),
		});

	return (
		<span className="text-sm text-muted">
			{parts.map((part, index) => (
				<Fragment key={part.key}>
					{index > 0 && " · "}
					{part.node}
				</Fragment>
			))}
		</span>
	);
};
