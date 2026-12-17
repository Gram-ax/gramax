import { useRouter } from "@core/Api/useRouter";
import Path from "@core/FileProvider/Path/Path";
import type { ClientArticleProps } from "@core/SitePresenter/SitePresenter";
import type ApiUrlCreator from "@core-ui/ApiServices/ApiUrlCreator";
import ButtonStateService from "@core-ui/ContextServices/ButtonStateService/ButtonStateService";
import WorkspaceService from "@core-ui/ContextServices/Workspace";
import useWatch from "@core-ui/hooks/useWatch";
import useGetArticleContextData from "@core-ui/ScopedContextWrapper/useGetArticleContextData";
import { ApiUrlCreatorStoreProvider } from "@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider";
import { useCatalogPropsStore } from "@core-ui/stores/CatalogPropsStore/CatalogPropsStore.provider";
import {
	type BaseEditorContext,
	bindEditor,
	type EditorContext as EditorContextType,
	type EditorPasteHandler,
	getEditorStore,
	setEditorStore,
} from "@core-ui/stores/EditorStore";
import LiveDiff from "@ext/git/core/Diff/components/LiveDiff";
import { updateEditorExtensions } from "@ext/git/core/Diff/components/store/EditorExtensionsStore";
import { useDiffExtensions } from "@ext/git/core/Diff/logic/hooks/useDiffExtensions";
import useGitConflictDiff from "@ext/git/core/Diff/logic/hooks/useGitConflictDiff";
import { isRevisionSession, parseScope, useLiveDiffSession } from "@ext/git/core/Diff/logic/live/liveDiffStore";
import { useArticleConflict } from "@ext/git/core/GitConflict/components/articleConflictContext";
import { Level, traced } from "@ext/loggers/opentelemetry";
import ArticleMat from "@ext/markdown/core/edit/components/ArticleMat";
import useContentEditorHooks from "@ext/markdown/core/edit/components/UseContentEditorHooks";
import {
	subscribeToInlineToolbarChanges,
	useShouldShowInlineToolbar,
} from "@ext/markdown/core/edit/logic/hooks/useShouldShowInlineToolbar";
import ElementGroups from "@ext/markdown/core/element/ElementGroups";
import ArticleTitleHelpers from "@ext/markdown/elements/article/edit/ArticleTitleHelpers";
import { InlineToolbar } from "@ext/markdown/elements/article/edit/helpers/InlineToolbar";
import CommentEditorProvider from "@ext/markdown/elements/comment/edit/logic/CommentEditorProvider";
import useCommentCallbacks from "@ext/markdown/elements/comment/edit/logic/hooks/useCommentCallbacks";
import Comment from "@ext/markdown/elements/comment/edit/model/comment";
import Controllers from "@ext/markdown/elements/controllers/controllers";
import CopyArticles from "@ext/markdown/elements/copyArticles/copyArticles";
import { InlineLinkMenu } from "@ext/markdown/elements/link/edit/components/LinkMenu/InlineLinkMenu";
import Placeholder from "@ext/markdown/elements/placeholder/placeholder";
import VideoFiles from "@ext/markdown/elements/video/edit/model/videoFiles";
import { cancelMaterialUsageHighlight } from "@ext/materialUsages/logic/highlightMaterialUsage";
import type { Range } from "@tiptap/core";
import Document from "@tiptap/extension-document";
import type { Mark, Node } from "@tiptap/pm/model";
import { EditorContent, EditorContext, type Extensions, type JSONContent, useEditor } from "@tiptap/react";
import { type RefObject, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { highlightFragmentInEditorByUrl } from "../../../../../components/Article/SearchHandler/logic/ArticleSearchFragmentHander";
import PageDataContextService from "../../../../../ui-logic/ContextServices/PageDataContext";
import OnAddMark from "../../../elements/onAdd/OnAddMark";
import OnDeleteMark from "../../../elements/onDocChange/OnDeleteMark";
import OnDeleteNode from "../../../elements/onDocChange/OnDeleteNode";
import useEditorContext from "../../../elementsUtils/editorContext/useEditorContext";
import { useGetEditorProps } from "../logic/useGetEditorProps";
import useSyncEditorDocument from "../logic/useSyncEditorDocument";
import EditorDestroyGuard from "./EditorDestroyGuard";
import ProseMirrorMountGuard from "./ProseMirrorMountGuard";
export const ContentEditorId = "ContentEditorId";

interface ContentEditorProps {
	articleId: string;
	content: string;
	extensions: Extensions;
	handlePaste: EditorPasteHandler;
	articlePropsRef: RefObject<ClientArticleProps>;
	apiUrlCreatorRef: RefObject<ApiUrlCreator>;
	onTitleLoseFocus: (props: { newTitle: string } & BaseEditorContext) => void;
	onUpdate: (editorContext: EditorContextType) => void;
	flushUpdate?: () => Promise<void>;
}

const resolvedFlush = async () => undefined;

const reportContentError = (articleId: string, error: Error) => {
	try {
		traced("ContentEditor.contentError", { level: Level.Important, args: [articleId] }, () => {
			throw error;
		});
	} catch {}
};

const ContentEditor = (props: ContentEditorProps) => {
	const {
		articleId,
		content,
		extensions,
		onTitleLoseFocus,
		onUpdate,
		handlePaste,
		articlePropsRef,
		apiUrlCreatorRef,
		flushUpdate = resolvedFlush,
	} = props;

	const catalogProps = useCatalogPropsStore((state) => state.data);
	const workspacePath = WorkspaceService.current()?.path;
	const router = useRouter();
	const materialUsageQuery = router?.query?.materialUsage;
	const pageDataContext = PageDataContextService.value;

	const catalogPropsRef = useRef(catalogProps);

	// The title handler writes to the file bypassing `onUpdate`; it must stay muted
	// while a revision is shown.
	const foreignContent = useRef(false);
	const [hasForeignContent, setHasForeignContent] = useState(false);
	const setForeignContent = useCallback((foreign: boolean) => {
		foreignContent.current = foreign;
		setHasForeignContent(foreign);
	}, []);
	const onTitleLoseFocusRef = useRef(onTitleLoseFocus);
	onTitleLoseFocusRef.current = onTitleLoseFocus;
	const guardedOnTitleLoseFocus = useCallback((props: { newTitle: string } & BaseEditorContext) => {
		if (foreignContent.current) return;
		onTitleLoseFocusRef.current(props);
	}, []);
	// `update` fires even with `editable: false` (cut expand changes node attrs);
	// foreign content must never be saved.
	const onUpdateRef = useRef(onUpdate);
	onUpdateRef.current = onUpdate;
	const guardedOnUpdate = useCallback((context: EditorContextType) => {
		if (foreignContent.current) return;
		onUpdateRef.current(context);
	}, []);

	const session = useLiveDiffSession();
	const revisionScope = isRevisionSession(session) ? parseScope(session.scope) : undefined;
	const revisionPath = session?.data?.sideBarData?.data?.filePath?.path;
	const revisionContext = useGetArticleContextData({
		articlePath:
			revisionScope && catalogProps?.name && revisionPath ? Path.join(catalogProps.name, revisionPath) : null,
		catalogName: revisionScope ? catalogProps?.name : null,
		scope: revisionScope,
	});
	const editorApiUrlCreator =
		revisionScope && !revisionContext.isLoading ? revisionContext.apiUrlCreator : apiUrlCreatorRef.current;
	// An article the reader agreed to let go leaves the catalog when the operation is published; until
	// then it is there to be read and the decision taken back, not to be written.
	const letGo = !!useArticleConflict().data?.deleteOnFinish;
	const letGoRef = useRef(letGo);
	letGoRef.current = letGo;
	const readOnly = !!revisionScope || letGo;

	const { onDeleteNodes, onDeleteMarks, onAddMarks } = useContentEditorHooks();
	const {
		onMarkAdded: onMarkAddedComment,
		onMarkDeleted: onMarkDeletedComment,
		onCommentSaved,
	} = useCommentCallbacks(articlePropsRef);
	const callbacksRef = useRef({
		handlePaste,
		onAddMarks,
		onDeleteMarks,
		onDeleteNodes,
		onMarkAddedComment,
		onMarkDeletedComment,
		onTitleLoseFocus: guardedOnTitleLoseFocus,
		onUpdate: guardedOnUpdate,
	});
	callbacksRef.current = {
		handlePaste,
		onAddMarks,
		onDeleteMarks,
		onDeleteNodes,
		onMarkAddedComment,
		onMarkDeletedComment,
		onTitleLoseFocus: guardedOnTitleLoseFocus,
		onUpdate: guardedOnUpdate,
	};
	catalogPropsRef.current = catalogProps;

	// biome-ignore lint/correctness/useExhaustiveDependencies: expected
	const ext = useMemo(
		() => [
			...extensions,
			Placeholder,
			Document.extend({ content: `paragraph ${ElementGroups.block}+` }),
			Controllers.configure({ editable: articlePropsRef.current?.template?.length > 0 }),
			OnDeleteNode.configure({ onDeleteNodes: (nodes: Node[]) => callbacksRef.current.onDeleteNodes(nodes) }),
			OnAddMark.configure({ onAddMarks: () => callbacksRef.current.onAddMarks() }),
			Comment.configure({
				onMarkAdded: (id: string) => callbacksRef.current.onMarkAddedComment(id),
				onMarkDeleted: (id: string, positions: Range[]) =>
					callbacksRef.current.onMarkDeletedComment(id, positions),
			}),
			CopyArticles,
			VideoFiles,
			OnDeleteMark.configure({ onDeleteMarks: (marks: Mark[]) => callbacksRef.current.onDeleteMarks(marks) }),
			ArticleTitleHelpers.configure({
				onTitleLoseFocus: ({ newTitle, articleProps, apiUrlCreator }) =>
					callbacksRef.current.onTitleLoseFocus({ newTitle, apiUrlCreator, articleProps }),
			}),
		],
		[extensions],
	);

	// The diff-editor store must get the set without these: it has its own, with its own baseline.
	const {
		extensions: diffExtensions,
		onEditorCreate: onDiffEditorCreate,
		updateDiffOptions,
	} = useDiffExtensions({
		enabled: false,
		isLeftPinned: true,
	});
	const extensionsList = useMemo(() => [...ext, ...diffExtensions], [ext, diffExtensions]);

	useEffect(() => {
		updateEditorExtensions(ext);
	}, [ext]);

	const editorProps = useGetEditorProps();

	const editor = useEditor(
		{
			content: JSON.parse(content) as JSONContent,
			extensions: extensionsList,
			enableContentCheck: true,
			onContentError: ({ error }) => reportContentError(articleId, error),
			injectCSS: false,
			editorProps: {
				...editorProps,
				handlePaste: (view, event, slice) =>
					callbacksRef.current.handlePaste(
						view,
						event,
						slice,
						apiUrlCreatorRef.current,
						articlePropsRef.current,
						catalogPropsRef.current,
					),
			},
			onUpdate: ({ editor }) =>
				guardedOnUpdate({
					editor,
					apiUrlCreator: apiUrlCreatorRef.current,
					articleProps: articlePropsRef.current,
				}),
			onCreate: ({ editor }) => onDiffEditorCreate(editor),
			// Carried in the options, not only in the effect below: tiptap re-applies the options it was
			// given whenever the component remounts — which is what taking the article out of the
			// catalog does to it — and an option that says `true` puts the editor back to writable.
			editable: !letGoRef.current,
		},
		[extensionsList],
	);

	// The editor reaches the comparison hook here as well as through `onCreate`: a remount hands the
	// hook a destroyed editor until the new one announces itself, and every option asked for in
	// between is dropped.
	useEffect(() => {
		if (!editor || editor.isDestroyed) return;
		onDiffEditorCreate(editor);
	}, [editor, onDiffEditorCreate]);

	useWatch(() => {
		if (!editor) return;

		const extension = editor.extensionManager.extensions.find((ext) => ext.name === "controllers");
		if (!extension) return;

		const editable = !!articlePropsRef.current?.template?.length;

		if (extension.options.editable !== editable) {
			extension.options.editable = editable;
			editor.view.updateState(editor.state);
		}
	}, [articlePropsRef.current?.template, editor]);

	// Foreign content: direct writers (comments) must not write to the file.
	useEditorContext(editor, { noWrite: readOnly });

	// Only on a real change: `setEditable` updates the view, and an update on an editor that is already
	// in that state reaches the save pipeline as an edit — which writes the document back over whatever
	// put the article into this state.
	useEffect(() => {
		if (!editor || editor.isDestroyed || editor.isEditable === !letGo) return;
		editor.setEditable(!letGo);
	}, [editor, letGo]);

	// Resume external document updates only after LiveDiff has restored the working state.
	useSyncEditorDocument(readOnly || hasForeignContent ? null : editor, articleId, content, extensionsList);

	useEffect(() => {
		if (!articleId || !editor || editor.isDestroyed || readOnly || hasForeignContent) return;
		highlightFragmentInEditorByUrl(apiUrlCreatorRef.current, workspacePath, materialUsageQuery);
		return cancelMaterialUsageHighlight;
	}, [editor, articleId, apiUrlCreatorRef, readOnly, hasForeignContent, workspacePath, materialUsageQuery]);

	useEffect(() => {
		if (!editor || editor.isDestroyed || !editor.isEditable) return;
		if (editor && !editor.state.doc.textContent) editor.commands.focus();
		if (editor) {
			bindEditor(editor, flushUpdate);
			setEditorStore({ isSmallEditor: false });
			if (typeof window !== "undefined" && window.debug) window.debug.editor = editor;
		}

		// The store is global and outlives this component: without this the last editor stays
		// there after unmount, destroyed, and every getEditorStore().editor consumer gets it.
		return () => {
			if (getEditorStore().editor === editor) setEditorStore({ editor: null, flushUpdate: null });
		};
	}, [editor, flushUpdate]);

	// biome-ignore lint/correctness/useExhaustiveDependencies: expected
	useEffect(() => {
		if (!editor) return;
		editor.storage.ai = editor.storage.ai || {};
		editor.storage.ai.enabled = pageDataContext.conf.ai.enabled;
	}, [editor, pageDataContext?.conf?.ai?.enabled]);

	const shouldShow = useShouldShowInlineToolbar();
	useGitConflictDiff(editor);

	return (
		<EditorContext.Provider value={{ editor }}>
			<ButtonStateService.Provider editor={editor}>
				<ApiUrlCreatorStoreProvider value={editorApiUrlCreator}>
					<CommentEditorProvider
						articlePropsRef={articlePropsRef}
						editor={editor}
						onCommentSaved={onCommentSaved}
						scopedArticle={readOnly}
					>
						<div>
							<InlineLinkMenu editor={editor} />
							<InlineToolbar
								editor={editor}
								refreshOn={subscribeToInlineToolbarChanges}
								shouldShow={shouldShow}
							/>
							<EditorDestroyGuard editor={editor}>
								<ProseMirrorMountGuard editor={editor}>
									<EditorContent
										data-iseditable={!readOnly}
										data-qa="article-editor"
										data-testid="article-editor"
										editor={editor}
									/>
								</ProseMirrorMountGuard>
							</EditorDestroyGuard>
							{editor && (
								<>
									<LiveDiff
										articlePath={articlePropsRef.current?.ref?.path}
										editor={editor}
										flushUpdate={flushUpdate}
										revisionContext={revisionScope ? revisionContext : undefined}
										setForeignContent={setForeignContent}
										updateDiffOptions={updateDiffOptions}
									/>
								</>
							)}
						</div>
					</CommentEditorProvider>
				</ApiUrlCreatorStoreProvider>
				<ArticleMat editor={editor} />
			</ButtonStateService.Provider>
		</EditorContext.Provider>
	);
};

export default ContentEditor;
