import type { QuestionType } from "@ext/markdown/elements/question/types";
import type { ComponentType } from "react";
import { RatingCardEditor } from "./RatingCardEditor";
import { ReaderInputPreview } from "./ReaderInputPreview";
import { ScaleCardEditor } from "./ScaleCardEditor";
import { SliderCardEditor } from "./SliderCardEditor";
import type { QuestionInputEditorProps } from "./types";

const ReaderPreview = ({ node }: QuestionInputEditorProps) => <ReaderInputPreview node={node} />;

const CARD_EDITORS: Partial<Record<QuestionType, ComponentType<QuestionInputEditorProps>>> = {
	date: ReaderPreview,
	user: ReaderPreview,
	number: ReaderPreview,
	slider: SliderCardEditor,
	scale: ScaleCardEditor,
	rating: RatingCardEditor,
};

export const QuestionInputEditor = (props: QuestionInputEditorProps) => {
	const Editor = CARD_EDITORS[props.node.attrs.type as QuestionType];
	if (!Editor) return null;
	return (
		<div className="w-full" contentEditable={false}>
			<Editor {...props} />
		</div>
	);
};
