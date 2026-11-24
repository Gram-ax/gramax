import { MinimizedArticleStyled } from "@components/Article/MiniArticle";
import { classNames } from "@components/libs/classNames";
import DiffPreviewCollapse from "@ext/git/core/Diff/components/DiffPreviewCollapse";
import { DIFF_PREVIEW_CLASS } from "@ext/git/core/Diff/components/diffPreviewClass";
import { conflictPreviewCompareOptions } from "@ext/git/core/Diff/logic/conflicts/previewCompareOptions";
import { getReactNodeRenderers } from "@ext/git/core/Diff/logic/getReactNodeRenderers";
import getExtensions from "@ext/markdown/core/edit/logic/getExtensions";
import ElementGroups from "@ext/markdown/core/element/ElementGroups";
import Comment from "@ext/markdown/elements/comment/edit/model/comment";
import type { GitConflictSideData } from "@ext/markdown/elements/gitConflict/edit/logic/gitConflictDocument";
import { DiffExtension, type DiffMode } from "@gaurussel/tiptap-diff-utility";
import type { JSONContent } from "@tiptap/core";
import Document from "@tiptap/extension-document";
import { EditorContent, useEditor } from "@tiptap/react";
import { useMemo } from "react";

interface GitConflictSidePreviewProps {
	side: GitConflictSideData;
	baseline?: JSONContent;
	mode: DiffMode;
	/** The side is a whole article, its title first, rather than blocks out of one. */
	wholeArticle?: boolean;
}

export const GitConflictSidePreview = ({ side, baseline, mode, wholeArticle }: GitConflictSidePreviewProps) => {
	const extensions = useMemo(
		() => [
			...getExtensions({ includeResources: true }),
			Comment.configure({ appendCommentToBody: true }),
			Document.configure({ content: `paragraph ${ElementGroups.block}+` }),
			...(baseline
				? [
						DiffPreviewCollapse,
						DiffExtension.configure({
							...conflictPreviewCompareOptions(),
							baseline,
							debounceMs: 0,
							enabled: true,
							mode,
							react: getReactNodeRenderers({}),
						}),
					]
				: []),
		],
		[baseline, mode],
	);
	const editor = useEditor(
		{
			extensions,
			content: { type: "doc", content: side.content },
			editable: false,
		},
		[side.content, extensions],
	);

	return (
		<MinimizedArticleStyled>
			<div className={classNames("article-body", {}, ["popup-article", DIFF_PREVIEW_CLASS])}>
				<EditorContent data-iseditable={false} data-whole-article={wholeArticle || undefined} editor={editor} />
			</div>
		</MinimizedArticleStyled>
	);
};
