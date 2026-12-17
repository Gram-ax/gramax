import type { ClientArticleProps } from "@core/SitePresenter/SitePresenter";
import type ApiUrlCreator from "@core-ui/ApiServices/ApiUrlCreator";
import type { ResourceServiceType } from "@core-ui/ContextServices/ResourceService/ResourceService";
import type { CommentBodies } from "@ext/markdown/elements/comment/edit/logic/clipboardComments";
import type { ClipboardSource, CopyFragmentHandler } from "@ext/markdown/elements/copyArticles/handlers/copy";
import { copy } from "@ext/markdown/elements/copyArticles/handlers/copy";
import type { EditorView } from "prosemirror-view";

export const handleCopy = (
	view: EditorView,
	event: ClipboardEvent,
	articleProps: ClientArticleProps,
	resourceService: ResourceServiceType,
	comments?: CommentBodies,
	source?: ClipboardSource,
	apiUrlCreator?: ApiUrlCreator,
	fragmentHandlers?: readonly CopyFragmentHandler[],
) => {
	event.preventDefault();
	copy(view, event, articleProps, resourceService, { comments, source, apiUrlCreator, fragmentHandlers });
};

export const handleCut = (
	view: EditorView,
	event: ClipboardEvent,
	articleProps: ClientArticleProps,
	resourceService: ResourceServiceType,
	comments?: CommentBodies,
	source?: ClipboardSource,
	apiUrlCreator?: ApiUrlCreator,
	fragmentHandlers?: readonly CopyFragmentHandler[],
) => {
	event.preventDefault();
	copy(view, event, articleProps, resourceService, {
		cut: view.editable,
		comments,
		source,
		apiUrlCreator,
		fragmentHandlers,
	});
};
