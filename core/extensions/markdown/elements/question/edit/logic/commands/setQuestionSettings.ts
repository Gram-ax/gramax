import t from "@ext/localization/locale/translate";
import { editName } from "@ext/markdown/elements/question/consts";
import { normalizeSettingValue } from "@ext/markdown/elements/question/logic/questionAttrs";
import type { QuestionSettings, QuestionType } from "@ext/markdown/elements/question/types";
import { clampCorrectToRange } from "@ext/quiz/logic/clampCorrectToRange";
import { findParentNode, type RawCommands } from "@tiptap/core";
import type { Node } from "@tiptap/pm/model";

export type QuestionSettingsPatch = {
	[K in keyof QuestionSettings | "required" | "multiple"]?: unknown;
};

const NPS_PATCH = { min: 0, max: 10, correctValue: null } as const;

const withSideEffects = (question: Node, patch: QuestionSettingsPatch): QuestionSettingsPatch => {
	if (patch.preset === "nps") {
		return {
			...patch,
			...NPS_PATCH,
			minLabel: question.attrs.minLabel ?? t("editor.question.scale.nps-min"),
			maxLabel: question.attrs.maxLabel ?? t("editor.question.scale.nps-max"),
		};
	}
	if ("multiple" in patch && !patch.multiple) return { ...patch, minPerRow: null, maxPerRow: null };
	return { ...patch, ...clampCorrectToRange(question.attrs.type as QuestionType, question.attrs, patch) };
};

export const setQuestionSettings: RawCommands["setQuestionSettings"] =
	(patch: QuestionSettingsPatch, questionPos?: number) =>
	({ commands }) =>
		commands.command(({ tr, dispatch }) => {
			const parent =
				questionPos === undefined
					? findParentNode((node) => node.type.name === editName)(tr.selection)
					: { pos: questionPos, node: tr.doc.nodeAt(questionPos) };
			if (parent?.node?.type.name !== editName) return false;
			const effective = withSideEffects(parent.node, patch);
			for (const [attr, value] of Object.entries(effective)) {
				tr.setNodeAttribute(
					parent.pos,
					attr,
					normalizeSettingValue(attr, value) ?? (attr === "required" || attr === "multiple" ? false : null),
				);
			}
			dispatch?.(tr);
			return true;
		});
