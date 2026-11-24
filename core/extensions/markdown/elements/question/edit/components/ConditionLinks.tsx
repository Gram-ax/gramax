import { type ConditionLinkItem, ConditionLinksPopover } from "@ext/conditions/components/ConditionLinksPopover";
import t from "@ext/localization/locale/translate";
import { quizConditionTargetLabel } from "@ext/markdown/elements/question/edit/components/useConditionParents";
import { getConditionLinks } from "@ext/markdown/elements/question/edit/logic/conditionLinksPlugin";
import type { ConditionLinkTarget } from "@ext/markdown/elements/question/edit/logic/conditions";
import { revealConditionTarget } from "@ext/markdown/elements/question/edit/logic/revealConditionTarget";
import { type Editor, useEditorState } from "@tiptap/react";
import { useMemo } from "react";

const NO_TARGETS: readonly ConditionLinkTarget[] = [];

const useAnswerLinks = (editor: Editor, answerId: string) =>
	useEditorState({
		editor,
		selector: ({ editor: current }) =>
			!current || current.isDestroyed
				? NO_TARGETS
				: (getConditionLinks(current.state).get(answerId) ?? NO_TARGETS),
	});

export const toConditionLinkItem = (target: ConditionLinkTarget): ConditionLinkItem => {
	const question = quizConditionTargetLabel(target);
	if (target.kind === "question") {
		return {
			key: `question-${target.nodeId}-${target.pos}`,
			icon: "circle-help",
			title: question,
			actionLabel: t("editor.question.condition.go-to-question"),
		};
	}
	return {
		key: `answer-${target.nodeId}-${target.pos}`,
		icon: "circle-dot",
		title: t("editor.question.condition.link-answer", {
			title: target.answerTitle || t("editor.question.condition.untitled-answer"),
		}),
		description: question,
		actionLabel: t("editor.question.condition.go-to-answer"),
	};
};

interface AnswerLinksButtonProps {
	editor: Editor;
	answerId: string;
	onOpenChange?: (open: boolean) => void;
}

export const AnswerLinksButton = ({ editor, answerId, onOpenChange }: AnswerLinksButtonProps) => {
	const targets = useAnswerLinks(editor, answerId);
	const items = useMemo(() => targets.map(toConditionLinkItem), [targets]);

	return (
		<ConditionLinksPopover
			items={items}
			onOpenChange={onOpenChange}
			onSelect={(item) => {
				const target = targets.find((candidate) => toConditionLinkItem(candidate).key === item.key);
				if (target) revealConditionTarget(editor, target);
			}}
		/>
	);
};
