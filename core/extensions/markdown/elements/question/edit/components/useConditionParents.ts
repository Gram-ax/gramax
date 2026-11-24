import type { ConditionPopoverProps } from "@ext/conditions/components/ConditionPopover";
import type { ConditionAction, ConditionSource } from "@ext/conditions/logic/types";
import t from "@ext/localization/locale/translate";
import { conditionParentTitle } from "@ext/markdown/elements/question/edit/components/conditionParentTitle";
import {
	type ConditionParent,
	type ConditionTarget,
	getConditionParents,
	getConditionTarget,
} from "@ext/markdown/elements/question/edit/logic/conditions";
import type { Node } from "@tiptap/pm/model";
import { type Editor, useEditorState } from "@tiptap/react";
import { useMemo } from "react";

export type GetPos = () => number | undefined;

export interface NodeConditionProps {
	editor: Editor;
	getPos: GetPos;
	showIf: string[] | null;
}

export type QuizConditionTarget = "question" | "answer";

const NO_PARENTS: ConditionParent[] = [];

export const useNodeDocState = <T>(
	editor: Editor,
	getPos: GetPos,
	select: (doc: Node, pos: number) => T,
	fallback: T,
) =>
	useEditorState({
		editor,
		selector: ({ editor: current }) => {
			if (!current || current.isDestroyed) return fallback;
			// getPos() is undefined once the node is deleted but its React view is not yet unmounted
			const pos = getPos();
			return pos === undefined ? fallback : select(current.state.doc, pos);
		},
	});

export const useConditionParents = (editor: Editor, getPos: GetPos): ConditionParent[] =>
	useNodeDocState(editor, getPos, getConditionParents, NO_PARENTS);

export const setNodeShowIf = (editor: Editor, pos: number | undefined, showIf: string[] | null) => {
	if (!editor || editor.isDestroyed || pos === undefined) return;
	editor
		.chain()
		.command(({ tr }) => {
			tr.setNodeAttribute(pos, "showIf", showIf?.length ? showIf : null);
			return true;
		})
		.run();
};

const toConditionSource = (parent: ConditionParent): ConditionSource => ({
	id: parent.id,
	title: conditionParentTitle(parent),
	ordinal: parent.ordinal,
	options: parent.answers,
});

export const quizConditionTargetLabel = (target: ConditionTarget) =>
	target.title ? `${t("quiz.info.question")} ${target.ordinal} · ${target.title}` : conditionParentTitle(target);

export const quizConditionAction = (kind: QuizConditionTarget, target: ConditionTarget): ConditionAction => ({
	icon: "eye",
	label:
		kind === "question"
			? t("editor.question.condition.show-question")
			: t("editor.question.condition.show-answer", { title: target.answerTitle ?? "" }),
});

const NO_TARGET: ConditionTarget = { ordinal: 0, title: "" };

export const useQuizCondition = (
	editor: Editor,
	getPos: GetPos,
	showIf: string[] | null,
	kind: QuizConditionTarget,
): ConditionPopoverProps => {
	const parents = useConditionParents(editor, getPos);
	const target = useNodeDocState(editor, getPos, getConditionTarget, null) ?? NO_TARGET;
	const sources = useMemo(() => parents.map(toConditionSource), [parents]);

	return {
		sources,
		value: showIf,
		target: quizConditionTargetLabel(target),
		action: quizConditionAction(kind, target),
		onChange: (next) => setNodeShowIf(editor, getPos(), next),
	};
};
