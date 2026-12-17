import { MinimizedArticleStyled } from "@components/Article/MiniArticle";
import SpinnerLoader from "@components/Atoms/SpinnerLoader";
import { cn } from "@core-ui/utils/cn";
import SmallEditor from "@ext/inbox/components/Editor/SmallEditor";
import type { InboxDraft } from "@ext/inbox/logic/inboxEditingSession";
import { isInboxDraftEmpty } from "@ext/inbox/logic/inboxEditingSession";
import t from "@ext/localization/locale/translate";
import getArticleWithTitle from "@ext/markdown/elements/article/edit/logic/getArticleWithTitle";
import { Placeholder } from "@ext/markdown/elements/placeholder/placeholder";
import { isNodeEmpty } from "@tiptap/core";
import type { JSONContent } from "@tiptap/react";
import { Button } from "@ui-kit/Button";
import { useMemo } from "react";
import { getInboxExtensions } from "./getInboxExtensions";

type InboxNoteFormProps = {
	id: string;
	draft: InboxDraft;
	tree: JSONContent | null;
	isSaving: boolean;
	onChange: (draft: InboxDraft, tree: JSONContent) => void;
	onDiscard: () => void;
	onSave: () => void;
};

const getText = (node: JSONContent): string =>
	node.text ?? node.content?.map(getText).join("\n").replace(/\n+/g, "\n").trim() ?? "";

export const InboxNoteForm = ({ id, draft, tree, isSaving, onChange, onDiscard, onSave }: InboxNoteFormProps) => {
	const extensions = useMemo(
		() => [
			...getInboxExtensions(),
			Placeholder.configure({
				includeChildren: false,
				placeholder: ({ editor, pos }) => {
					const { doc } = editor.state;
					if (pos === 0) return t("inbox.placeholders.title");

					const bodyStart = doc.firstChild.nodeSize;
					if (pos === bodyStart && isNodeEmpty(doc.copy(doc.content.cut(bodyStart)))) {
						return t("inbox.placeholders.content");
					}
				},
			}),
		],
		[],
	);

	return (
		<section
			aria-label={draft.title || t("article.no-name")}
			className="relative flex flex-col gap-2 border-y border-secondary-border bg-secondary-bg/50 px-4 py-3"
		>
			{tree ? (
				<MinimizedArticleStyled>
					<SmallEditor
						articleType="inbox"
						className={cn(
							"text-xs",
							"[&_[data-qa=article-editor]>.ProseMirror>p]:!leading-4",
							"[&_[data-qa=article-editor]>.ProseMirror>*:last-child]:!mb-0",
							"[&_[data-qa=article-editor]>.ProseMirror>p:first-of-type]:!text-sm",
							"[&_[data-qa=article-editor]>.ProseMirror>p:first-of-type]:!font-medium",
						)}
						content={getArticleWithTitle(draft.title, tree)}
						disableArticleMat
						disableInlineToolbar
						disableToolbar
						extensions={extensions}
						id={id}
						manualSave
						props={{ title: draft.title, content: tree }}
						updateCallback={(_, content, title) => onChange({ title, content: getText(content) }, content)}
					/>
				</MinimizedArticleStyled>
			) : (
				<SpinnerLoader />
			)}
			<div className="relative z-10 flex justify-end gap-2">
				<Button className="!shadow-none" disabled={isSaving} onClick={onDiscard} size="xs" variant="outline">
					{t("cancel")}
				</Button>
				<Button
					className="!shadow-none"
					disabled={isSaving || isInboxDraftEmpty(draft)}
					onClick={onSave}
					size="xs"
				>
					{t("save")}
				</Button>
			</div>
		</section>
	);
};
