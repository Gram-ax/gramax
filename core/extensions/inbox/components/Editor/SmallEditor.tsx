import { useForceSaveHandle } from "@components/Article/useForceSaveHandle";
import { useSaveArticle } from "@components/Article/useSaveArticle";
import ApiUrlCreator from "@core-ui/ApiServices/ApiUrlCreator";
import FetchService from "@core-ui/ApiServices/FetchService";
import MimeTypes from "@core-ui/ApiServices/Types/MimeTypes";
import PageDataContextService from "@core-ui/ContextServices/PageDataContext";
import ResourceService from "@core-ui/ContextServices/ResourceService/ResourceService";
import { useResourceStoreContext } from "@core-ui/ContextServices/ResourceService/store/ResourceStore.provider";
import {
	ApiUrlCreatorStoreProvider,
	useApiUrlCreator,
} from "@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider";
import { useCatalogPropsStore } from "@core-ui/stores/CatalogPropsStore/CatalogPropsStore.provider";
import { timing } from "@core-ui/timings";
import { cn } from "@core-ui/utils/cn";
import { pasteFragmentOrFiles } from "@core-ui/utils/EditorCallbacks";
// biome-ignore lint/style/noRestrictedImports: refactor in future releases
import styled from "@emotion/styled";
import type { ArticleProviderType } from "@ext/articleProvider/logic/ArticleProvider";
import { useDiffExtensions } from "@ext/git/core/Diff/logic/hooks/useDiffExtensions";
import useGitConflictDiff from "@ext/git/core/Diff/logic/hooks/useGitConflictDiff";
import useProviderItemDiff from "@ext/git/core/Diff/logic/hooks/useProviderItemDiff";
import { useIsPublishPanelOpen } from "@ext/git/core/GitPublish/PublishPanel/usePublishPanel";
import SmallEditorToolbar from "@ext/inbox/components/Editor/SmallEditorToolbar";
import ArticleMat from "@ext/markdown/core/edit/components/ArticleMat";
import type { ToolbarMenuProps } from "@ext/markdown/core/edit/components/Menu/Menus/Toolbar";
import useContentEditorHooks from "@ext/markdown/core/edit/components/UseContentEditorHooks";
import {
	subscribeToInlineToolbarChanges,
	useShouldShowInlineToolbar,
} from "@ext/markdown/core/edit/logic/hooks/useShouldShowInlineToolbar";
import type { InlineToolbarButtons } from "@ext/markdown/elements/article/edit/helpers/InlineEditPanel";
import { InlineToolbar } from "@ext/markdown/elements/article/edit/helpers/InlineToolbar";
import CopyArticles from "@ext/markdown/elements/copyArticles/copyArticles";
import imageHandlePaste from "@ext/markdown/elements/image/edit/logic/imageHandlePaste";
import { InlineLinkMenu } from "@ext/markdown/elements/link/edit/components/LinkMenu/InlineLinkMenu";
import OnDeleteMark from "@ext/markdown/elements/onDocChange/OnDeleteMark";
import OnDeleteNode from "@ext/markdown/elements/onDocChange/OnDeleteNode";
import { deleteMarkFiles } from "@ext/markdown/elements/onDocChange/resourceDeletions";
import { withoutVideoPlaceholders } from "@ext/markdown/elements/video/edit/logic/videoUploads";
import VideoFiles, { VIDEO_FILES } from "@ext/markdown/elements/video/edit/model/videoFiles";
import { setEditorContext } from "@ext/markdown/elementsUtils/editorContext/EditorContext";
import type { Mark } from "@tiptap/pm/model";
import type { EditorView } from "@tiptap/pm/view";
import { type Editor, EditorContent, type Extensions, type JSONContent, useEditor } from "@tiptap/react";
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";

type MiniProps<T> = T extends { title: string; content: JSONContent } ? T : { title: string; content: JSONContent };

interface SmallEditorOptions {
	menuProps?: ToolbarMenuProps;
}

const SmallEditorWrapper = styled.div`
	display: flex;
	flex-direction: column;
	height: 100%;

	.full-article {
		display: flex;
		flex-direction: column;
		height: 100%;
	}

	.mini-article {
		flex: 1 1 0px;
		display: flex;
		flex-direction: column;
	}

	.mini-article-page-wrapper {
		gap: 1rem;
		flex: 1 1 0px;
		display: flex;
		flex-direction: column;
	}

	.mini-article-container {
		height: 100%;
		display: flex;
		flex-direction: column;
	}

	.mini-article-body {
		flex: 1;
		display: flex;
		position: relative;
		flex-direction: column;
	}

	.article-body {
		flex: unset;
	}
`;

interface SmallEditorProps<T> {
	id: string;
	props: MiniProps<T>;
	content: JSONContent;
	articleType: ArticleProviderType;
	diffPath?: string;
	extensions?: Extensions;
	options?: SmallEditorOptions;
	className?: string;
	disableToolbar?: boolean;
	inlineToolbarButtons?: InlineToolbarButtons;
	updateCallback?: (id: string, content: JSONContent, title: string) => void;
	manualSave?: boolean;
	disableArticleMat?: boolean;
	disableInlineToolbar?: boolean;
}

const defaultContent = { type: "doc", content: [{ type: "paragraph" }, { type: "paragraph" }] };

const editorButtons: InlineToolbarButtons = {
	inlineGroup: {
		file: false,
		comment: false,
		prettify: false,
		discuss: false,
	},
};

const SmallEditor = <T extends MiniProps<unknown>>(proprs: SmallEditorProps<T>) => {
	const {
		id,
		props,
		content = defaultContent,
		articleType,
		diffPath,
		extensions = [],
		updateCallback,
		options,
		className,
		inlineToolbarButtons = editorButtons,
		disableToolbar = false,
		manualSave = false,
		disableArticleMat = false,
		disableInlineToolbar = false,
	} = proprs;
	const apiUrlCreator = useApiUrlCreator();
	const resourceService = ResourceService.value;
	const resourceStore = useResourceStoreContext();

	const newApiUrlCreator = useMemo(() => {
		return ApiUrlCreator.createFrom(apiUrlCreator, id, articleType);
	}, [apiUrlCreator, id, articleType]);

	const updateContent = useCallback(
		async (content: JSONContent, title: string) => {
			const url = apiUrlCreator.updateFileInGramaxDir(id, articleType);

			const articleProps = {
				...props,
				title,
			};

			await FetchService.fetch(url, JSON.stringify({ editTree: content, props: articleProps }), MimeTypes.json);
			updateCallback?.(id, content, title);
		},
		[id, apiUrlCreator, props, articleType, updateCallback],
	);

	// Same ownership as the article editor: one `save` hold from edit to durable write, and an
	// unfired debounce is flushed on unmount rather than cancelled. The plain `useDebounce` that
	// used to be here cancelled the write when the panel closed, dropping the last edits silently.
	//
	// Keyed by newApiUrlCreator: memoized by (apiUrlCreator, id, articleType), so it changes
	// exactly when the edited item does.
	const saves = useSaveArticle({
		articleKey: newApiUrlCreator,
		articlePath: newApiUrlCreator.articlePath,
		catalogName: newApiUrlCreator.catalogName!,
		delayMs: timing("saveDebounceMs"),
	});

	const onUpdateContent = useCallback(
		({ editor }: { editor: Editor }) => {
			const json = withoutVideoPlaceholders(editor.state).toJSON();
			const title = editor.state.doc.firstChild?.textContent?.trim();
			json.content.shift();
			if (manualSave) {
				updateCallback?.(id, json, title);
				return;
			}
			// Content is captured at edit time, not read at write time: in between the user can close
			// the panel or switch to another item.
			saves.onContentChanged(() => updateContent(json, title));
		},
		[saves, updateContent, id, manualSave, updateCallback],
	);

	useForceSaveHandle(saves.flush);

	const updateLinkExtansion = useCallback(() => {
		if (!newApiUrlCreator) return;
		const linkExtension = extensions.find((ext) => ext.name === "link");

		if (!linkExtension) return;
		linkExtension.options.apiUrlCreator = newApiUrlCreator;
	}, [extensions, newApiUrlCreator]);

	const editorExtensions = useMemo(() => {
		updateLinkExtansion();
		return extensions;
	}, [extensions, updateLinkExtansion]);

	// Its own, not the one the context offers: the inbox mounts this editor over an article, and the
	// nearest ref there belongs to that article rather than to the note being written.
	const articleRef = useRef<HTMLDivElement>(null);
	const { onDeleteNodes } = useContentEditorHooks();

	// biome-ignore lint/correctness/useExhaustiveDependencies: expected
	const onDeleteMarks = useCallback(
		(marks: Mark[]): void => {
			if (!resourceService?.id) return;
			deleteMarkFiles(marks, resourceService);
		},
		[resourceService],
	);

	const catalogProps = useCatalogPropsStore((state) => state.data);
	const pageDataContext = PageDataContextService.value;

	// biome-ignore lint/correctness/useExhaustiveDependencies: expected
	const handlePaste = useCallback(
		(view: EditorView, event: ClipboardEvent) => {
			if (!resourceService?.id) return false;
			const args = {
				view,
				event,
				apiUrlCreator: newApiUrlCreator,
				resourceService,
				catalogProps,
				pageDataContext,
			};
			return pasteFragmentOrFiles(args, () => imageHandlePaste(view, event, id, resourceService));
		},
		[resourceService, id, newApiUrlCreator, catalogProps, pageDataContext],
	);

	const editorDependency = manualSave ? id : content;
	// A conflict is shown the same way wherever the article is edited, and the stripe that shows it
	// is drawn from the diff lines model: without these the node renders as my version alone.
	const {
		extensions: diffExtensions,
		onEditorCreate: onDiffEditorCreate,
		updateDiffOptions,
	} = useDiffExtensions({
		enabled: false,
		isLeftPinned: true,
	});
	const editor = useEditor(
		{
			onUpdate: onUpdateContent,
			content: content,
			injectCSS: false,
			extensions: [
				...editorExtensions,
				...diffExtensions,
				OnDeleteNode.configure({ onDeleteNodes }),
				OnDeleteMark.configure({ onDeleteMarks }),
				CopyArticles.configure({ apiUrlCreator: newApiUrlCreator, resourceService }),
				VideoFiles.configure({ apiUrlCreator, resourceService }),
			],
			editable: true,
			editorProps: {
				handlePaste,
			},
			onCreate: ({ editor }) => onDiffEditorCreate(editor),
			autofocus: content?.content?.length === 2,
		},
		[editorDependency],
	);

	// biome-ignore lint/correctness/useExhaustiveDependencies: shouldn't be removed
	useLayoutEffect(() => {
		if (!editor || editor.isDestroyed) return;
		setEditorContext(editor, {
			articleRef,
			apiUrlCreator: newApiUrlCreator,
			catalogProps,
			pageDataContext,
			resourceService,
			resourceStore,
		});
	}, [editor, newApiUrlCreator, catalogProps, pageDataContext, resourceService, resourceStore]);

	useGitConflictDiff(editor);
	const isPublishOpen = useIsPublishPanelOpen();
	const [showDiff, setShowDiff] = useState(isPublishOpen);
	const diffToggle = useMemo(
		() => ({
			active: showDiff,
			onToggle: () => setShowDiff((show) => !show),
			disabled: !diffPath,
		}),
		[showDiff, diffPath],
	);

	useEffect(() => {
		setShowDiff(isPublishOpen);
	}, [isPublishOpen]);

	useProviderItemDiff({ editor, enabled: showDiff, path: diffPath, title: props.title, updateDiffOptions });

	// biome-ignore lint/correctness/useExhaustiveDependencies: expected
	useEffect(() => {
		if (!editor || editor.isDestroyed || !resourceService) return;

		for (const extension of editor.extensionManager.extensions)
			if (extension.name === "copyArticles" || extension.name === VIDEO_FILES)
				extension.options.resourceService = resourceService;
	}, [resourceService?.data]);

	const shouldShow = useShouldShowInlineToolbar();

	return (
		<ApiUrlCreatorStoreProvider value={newApiUrlCreator}>
			<SmallEditorWrapper className={cn("article", className)} ref={articleRef}>
				<div className="mini-article">
					<div className="mini-article-body">
						{!disableInlineToolbar && <InlineLinkMenu editor={editor} />}
						{!disableInlineToolbar && (
							<InlineToolbar
								buttons={inlineToolbarButtons}
								editor={editor}
								refreshOn={subscribeToInlineToolbarChanges}
								shouldShow={shouldShow}
							/>
						)}
						<EditorContent
							className={"article-body"}
							data-iseditable={true}
							data-qa="article-editor"
							data-testid="article-editor"
							editor={editor}
						/>
						{!disableArticleMat && <ArticleMat editor={editor} />}
					</div>
				</div>
				{editor && !disableToolbar && (
					<SmallEditorToolbar editor={editor} {...options?.menuProps} diffToggle={diffToggle} />
				)}
			</SmallEditorWrapper>
		</ApiUrlCreatorStoreProvider>
	);
};

export default memo(SmallEditor);
