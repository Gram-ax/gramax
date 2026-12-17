import { classNames } from "@components/libs/classNames";
// biome-ignore lint/style/noRestrictedImports: legacy emotion component; Tailwind migration is out of scope
import styled from "@emotion/styled";
import type { Editor } from "@tiptap/core";
import { type CSSProperties, memo, useCallback } from "react";

const READ_ONLY: CSSProperties = { pointerEvents: "none", minHeight: "15vh", flexGrow: 0 };

interface ArticleMatProps {
	editor?: Editor;
	className?: string;
	style?: CSSProperties;
}

const ArticleMat = memo(({ editor, className, style }: ArticleMatProps) => {
	const onClickHandler = useCallback(() => {
		// The mat inserts via a command that bypasses the editor's `editable`; this is the only guard.
		if (!editor?.isEditable) return;
		const doc = editor.state.doc;
		const lastChild = doc.lastChild;
		const inNotParagraph = lastChild && lastChild.type.name !== "paragraph";
		const voidParagraph = lastChild && lastChild.type.name === "paragraph" && lastChild.textContent.length === 0;
		if (inNotParagraph || !voidParagraph) {
			editor
				.chain()
				.command(({ tr, dispatch }) => {
					const emptyParagraph = editor.schema.nodes.paragraph.create();
					const transaction = tr.insert(doc.content.size, emptyParagraph);
					if (dispatch) {
						dispatch(transaction);
					}
					return true;
				})
				.focus("end", { scrollIntoView: false })
				.run();
		} else {
			editor?.commands.focus("end");
		}
	}, [editor]);

	return (
		<div
			className={classNames("mat-under-article", {}, [className])}
			data-testid="article-bottom"
			onClick={onClickHandler}
			// Without an editor (a read-only article, as on the portal) there is nothing to click into: the room under
			// any article is half the editor's, and it does not stretch to the bottom of a short page.
			style={{ ...(editor ? null : READ_ONLY), ...style }}
		/>
	);
});

export const getMat = () => {
	const matCollection = document.getElementsByClassName("mat-under-article");
	if (matCollection && matCollection.length > 0) {
		return matCollection.item(0);
	}

	return null;
};

export default styled(ArticleMat)`
	&.mat-under-article {
		flex-grow: 1;
		background: transparent;
		cursor: text;
		width: 100%;
		min-height: 30vh;
	}
`;
