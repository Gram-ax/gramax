import type { SetContentResult } from "@app/commands/article/features/setContent";
import type { ArticleComponentProps } from "@components/Article/Article";
import { useFileLines } from "@components/Article/useFileLines";
import { useForceSaveHandle } from "@components/Article/useForceSaveHandle";
import { useSaveArticle } from "@components/Article/useSaveArticle";
import DiffFileInput from "@components/Atoms/FileInput/DiffFileInput/DiffFileInput";
import FileInput from "@components/Atoms/FileInput/FileInput";
import { useArticleWideContent } from "@components/Layouts/CatalogLayout/ArticleLayout/useArticleDimensions";
import { useRouter } from "@core/Api/useRouter";
import { ArticleSaveMode } from "@core/FileStructue/Article/ArticleSaveMode";
import { FRONTMATTER_ERROR_CODE, type FrontmatterRepairIssue } from "@core/FileStructue/Article/FrontmatterError";
import FetchService from "@core-ui/ApiServices/FetchService";
import readResponseError from "@core-ui/ApiServices/readResponseError";
import Method from "@core-ui/ApiServices/Types/Method";
import MimeTypes from "@core-ui/ApiServices/Types/MimeTypes";
import { useApiUrlCreator } from "@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider";
import { useArticlePropsStore } from "@core-ui/stores/ArticlePropsStore/ArticlePropsStore.provider";
import { timing } from "@core-ui/timings";
import ErrorConfirmService from "@ext/errorHandlers/client/ErrorConfirmService";
import ArticleDiffViewWrapper from "@ext/git/core/Diff/components/ArticleDiffViewWrapper";
import { isLiveDiffPage } from "@ext/git/core/Diff/logic/live/liveDiffStore";
import { useLiveDiffBinding } from "@ext/git/core/Diff/logic/live/useLiveDiffBinding";
import withoutFrontMatter from "@ext/git/core/Diff/logic/live/withoutFrontMatter";
import t from "@ext/localization/locale/translate";
import { tCode } from "@ext/localization/locale/translateTemplate";
import { Alert, AlertButton, AlertDescription, AlertIcon, AlertTitle } from "@ui-kit/Alert";
import { Popover, PopoverContent, PopoverTrigger } from "@ui-kit/Popover";
import { toast } from "@ui-kit/Toast";
import type { editor as MonacoEditor } from "monaco-editor";
import type * as MonacoType from "monaco-editor/esm/vs/editor/editor.api";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";

// `.article h5` carries heading margins here, so `asChild` keeps the styling and drops the element.
const Title = ({ children }: { children: string }) => (
	<AlertTitle asChild>
		<span>{children}</span>
	</AlertTitle>
);

type RawError = { error: string; line?: number; repairIssue?: FrontmatterRepairIssue };

const repairRemedy = (issue?: FrontmatterRepairIssue) => {
	if (issue === "delimiters") return tCode("article.raw-markdown.remedy.delimiters", { delimiter: "---" });
	if (issue === "mapping") return t("article.raw-markdown.remedy.mapping");
	return t("article.raw-markdown.remedy.properties");
};

const RawFileNotice = ({ error }: { error: RawError | null }) => (
	<Alert className="mb-4" focus="high" status="warning">
		<AlertIcon icon="alert-circle" />
		<Title>{t("article.unreadable.properties.title")}</Title>
		<AlertDescription>{t("article.raw-markdown.description")}</AlertDescription>
		<Popover>
			<PopoverTrigger asChild>
				<AlertButton>{t("article.raw-markdown.details")}</AlertButton>
			</PopoverTrigger>
			<PopoverContent align="end" className="max-w-sm space-y-2 p-3 text-sm">
				<p>{repairRemedy(error?.repairIssue)}</p>
				{error?.error && (
					<>
						<div className="font-medium">{t("technical-details")}</div>
						<pre className="max-h-48 overflow-auto text-xs">{error.error}</pre>
					</>
				)}
			</PopoverContent>
		</Popover>
	</Alert>
);

// Both widgets share this model, so the undo stack survives switching between them.
export const markdownModelPath = (articlePath: string) => `inmemory://gramax/${articlePath}`;
// Monaco returns an existing model by URI without applying the new value; per-session paths
// keep a previous baseline from showing up.
const baselineModelPath = (articlePath: string, sessionId: number) =>
	`${markdownModelPath(articlePath)}#base:${sessionId}`;
const revisionModelPath = (articlePath: string, sessionId: number) =>
	`${markdownModelPath(articlePath)}#rev:${sessionId}`;

const OPTIONS = { glyphMargin: false } as const;
const DIFF_OPTIONS = {
	renderSideBySide: false,
	useInlineViewWhenSpaceIsLimited: false,
	renderOverviewRuler: false,
	glyphMargin: false,
} as const;

export const ArticleMarkdownRenderer = (props: ArticleComponentProps<"markdown">) => {
	if (props.data.diff && !isLiveDiffPage(props.data)) {
		return <ArticleDiffViewWrapper data={props.data.diff} isReadOnly={props.isReadOnly} />;
	}

	return <MarkdownArticle key={props.data.articleProps.ref.path} {...props} />;
};

const MarkdownArticle = ({ data, isReadOnly }: ArticleComponentProps<"markdown">) => {
	const wideContent = useArticleWideContent();
	const router = useRouter();
	const apiUrlCreator = useApiUrlCreator();
	const apiUrlCreatorRef = useRef(apiUrlCreator);
	apiUrlCreatorRef.current = apiUrlCreator;

	const isTemplate = useArticlePropsStore((state) => !!state.data?.template);
	const articlePath = data.articleProps.ref.path;
	// Refreshes after a repair return the body alone, while this Monaco model still holds the whole file.
	const [hasRepairEdits, setHasRepairEdits] = useState(false);
	const isRaw = Boolean(data.isWholeFile) || hasRepairEdits;
	const { label, reveal } = useFileLines(isRaw ? 1 : (data.bodyStartLine ?? 1), {
		selectLine: !isRaw,
		fallbackLine: isRaw && !hasRepairEdits ? data.frontmatterErrorLine : undefined,
	});
	const [rawError, setRawError] = useState<RawError | null>(null);
	const [isChecking, setIsChecking] = useState(false);
	const [savedContent, setSavedContent] = useState<string | null>(null);
	const content = data.content ?? "";
	const contentRef = useRef(content);
	contentRef.current = content;
	// Only the working model writes here; revision content must never reach the saved file.
	const latestValueRef = useRef(content);

	const isContentSyncRef = useRef(false);
	const didReopenArticle = useRef(false);

	useEffect(() => {
		if (didReopenArticle.current || savedContent === null || savedContent !== latestValueRef.current) return;
		didReopenArticle.current = true;
		router.pushQuery({ ...router.query, mode: undefined, line: undefined });
		toast(t("article.raw-markdown.restored"), { status: "success", icon: "circle-check" });
	}, [router, savedContent]);

	const syncEditorContent = useCallback((editor: MonacoEditor.IStandaloneCodeEditor) => {
		const content = contentRef.current;
		latestValueRef.current = content;
		if (editor.getValue() === content) return;

		isContentSyncRef.current = true;
		try {
			editor.setValue(content);
		} finally {
			isContentSyncRef.current = false;
		}
	}, []);

	const saves = useSaveArticle({
		articleKey: articlePath,
		catalogName: apiUrlCreator.catalogName,
		articlePath,
		delayMs: timing("saveDebounceMs"),
	});

	const saveContent = useCallback(
		(content: string) => {
			const url = apiUrlCreatorRef.current.setArticleContent(
				articlePath,
				isRaw ? ArticleSaveMode.StrictFile : ArticleSaveMode.Body,
			);
			saves.onContentChanged(async () => {
				if (isRaw && latestValueRef.current !== content) return;
				// The API parses every body that is valid JSON: encoded, a text like `123` stays a string.
				const response = await FetchService.fetch<SetContentResult>(
					url,
					JSON.stringify(content),
					MimeTypes.text,
					Method.POST,
					false,
				);

				if (!isRaw) {
					if (!response.ok) throw new Error(`markdown article save failed: ${response.status}`);
					return;
				}
				if (response.ok) {
					if (latestValueRef.current === content) setSavedContent(content);
					return;
				}

				const error = await readResponseError(response);
				if (error?.props?.errorCode === FRONTMATTER_ERROR_CODE) {
					const position = error.props.position;
					if (latestValueRef.current === content) {
						setIsChecking(false);
						setRawError({
							error: error.props.reason,
							line: position?.trustworthy ? position.line : undefined,
							repairIssue: error.props.repairIssue,
						});
					}
					return;
				}

				ErrorConfirmService.notify(error);
			});
		},
		[articlePath, isRaw, saves],
	);

	useForceSaveHandle(saves.flush);

	const workingEditor = useRef<MonacoEditor.IStandaloneCodeEditor | null>(null);
	const [highlightEditor, setHighlightEditor] = useState<MonacoEditor.IStandaloneCodeEditor | null>(null);
	const monacoRef = useRef<typeof MonacoType | null>(null);
	const viewState = useRef<MonacoEditor.ICodeEditorViewState | null>(null);
	const ownedModels = useRef(new Set<string>());
	const own = (path: string) => {
		ownedModels.current.add(path);
		return path;
	};
	// Passed to widgets once: changing the value prop makes Monaco overwrite the model.
	const initialContent = useRef(data.content ?? "");

	const { session, on } = useLiveDiffBinding({ articlePath, view: "markdown" });

	const takeViewState = useCallback(() => {
		const state = workingEditor.current?.saveViewState();
		if (state) viewState.current = state;
	}, []);
	const adopt = useCallback((editor: MonacoEditor.IStandaloneCodeEditor, monaco: typeof MonacoType) => {
		monacoRef.current = monaco;
		workingEditor.current = editor;
		setHighlightEditor(editor);
		// https://github.com/microsoft/monaco-editor/issues/4448
		editor.updateOptions({ glyphMargin: false });
		if (viewState.current) editor.restoreViewState(viewState.current);
	}, []);

	// Snapshot in the layout phase, before the child's passive cleanup disposes the outgoing editor.
	const revision = on ? session.revision : undefined;
	const mode = !on ? "plain" : revision ? "revision" : "diff";
	const noticeLine = rawError ? rawError.line : data.frontmatterErrorLine;
	const errorLine = isChecking ? undefined : noticeLine;
	useEffect(() => {
		if (!highlightEditor || mode === "revision" || !errorLine) return;
		const model = highlightEditor.getModel();
		if (!model || errorLine < 1 || errorLine > model.getLineCount()) return;

		const decorations = highlightEditor.createDecorationsCollection([
			{
				range: { startLineNumber: errorLine, endLineNumber: errorLine, startColumn: 1, endColumn: 1 },
				options: {
					isWholeLine: true,
					className: "bg-status-error-primary-bg",
					lineNumberClassName: "bg-status-error-primary-bg",
				},
			},
		]);
		return () => decorations.clear();
	}, [highlightEditor, mode, errorLine]);
	// biome-ignore lint/correctness/useExhaustiveDependencies: the snapshot is needed exactly on widget switch
	useLayoutEffect(() => () => takeViewState(), [mode]);

	// biome-ignore lint/correctness/useExhaustiveDependencies: cleanup must run on every article change, not only on unmount
	useEffect(
		() => () => {
			const monaco = monacoRef.current;
			if (!monaco) return;
			// React runs this cleanup before the child's, so the diff editor may still show these models, and
			// Monaco reports a model disposed under a live diff editor as an error. Detach them first.
			const owned = new Set([...ownedModels.current].map((path) => monaco.Uri.parse(path).toString()));
			for (const editor of monaco.editor.getDiffEditors()) {
				const model = editor.getModel();
				if (model && (owned.has(model.original.uri.toString()) || owned.has(model.modified.uri.toString())))
					editor.setModel(null);
			}
			for (const path of ownedModels.current) monaco.editor.getModel(monaco.Uri.parse(path))?.dispose();
			ownedModels.current.clear();
		},
		[articlePath],
	);

	const readOnly = isReadOnly || isTemplate;
	const onChange = (value: string) => {
		if (readOnly || isContentSyncRef.current) return;
		latestValueRef.current = value;
		if (isRaw) {
			setHasRepairEdits(true);
			setIsChecking(true);
			setSavedContent(null);
		}
		saveContent(value);
	};

	// Keep the whole-file buffer once editing starts, even if the refreshed page supplies only the body.
	// biome-ignore lint/correctness/useExhaustiveDependencies: article path and content trigger a sync through contentRef
	useLayoutEffect(() => {
		if (hasRepairEdits || mode === "revision" || !workingEditor.current) return;
		syncEditorContent(workingEditor.current);
	}, [articlePath, content, syncEditorContent, hasRepairEdits]);

	return (
		<div className="w-full">
			<div className="w-full h-full justify-self-center">
				<div className={wideContent.className} style={wideContent.style}>
					{isRaw && <RawFileNotice error={rawError} />}
					{mode === "plain" && (
						<FileInput
							height={"85dvh"}
							keepCurrentModel
							onChange={onChange}
							onMount={(editor, monaco) => {
								adopt(editor, monaco);
								reveal(editor);
							}}
							options={{ ...OPTIONS, readOnly, lineNumbers: label }}
							path={own(markdownModelPath(articlePath))}
							style={{ padding: "0" }}
							theme={{ dark: "article-dark", light: "light" }}
							value={initialContent.current}
						/>
					)}
					{mode === "diff" && (
						<DiffFileInput
							containerStyles={{ padding: "0" }}
							height={"85dvh"}
							modified={initialContent.current}
							modifiedModelPath={own(markdownModelPath(articlePath))}
							onChange={onChange}
							onMount={(editor, monaco) => {
								editor.getOriginalEditor().updateOptions({ glyphMargin: false });
								const modified = editor.getModifiedEditor();
								adopt(modified, monaco);
								if (isRaw) reveal(modified);
							}}
							options={{ ...DIFF_OPTIONS, readOnly }}
							original={withoutFrontMatter(session.baseline?.content ?? "")}
							originalModelPath={own(baselineModelPath(articlePath, session.id))}
						/>
					)}
					{mode === "revision" && session.baseline && (
						<DiffFileInput
							containerStyles={{ padding: "0" }}
							height={"85dvh"}
							modified={withoutFrontMatter(revision.content ?? "")}
							modifiedModelPath={own(revisionModelPath(articlePath, session.id))}
							onMount={(editor, monaco) => {
								monacoRef.current = monaco;
								editor.getOriginalEditor().updateOptions({ glyphMargin: false });
								editor.getModifiedEditor().updateOptions({ glyphMargin: false });
							}}
							options={{ ...DIFF_OPTIONS, readOnly: true }}
							original={withoutFrontMatter(session.baseline.content ?? "")}
							originalModelPath={own(baselineModelPath(articlePath, session.id))}
						/>
					)}
					{mode === "revision" && !session.baseline && (
						<FileInput
							height={"85dvh"}
							onMount={(editor, monaco) => {
								monacoRef.current = monaco;
								editor.updateOptions({ glyphMargin: false });
							}}
							options={{ ...OPTIONS, readOnly: true }}
							path={own(revisionModelPath(articlePath, session.id))}
							style={{ padding: "0" }}
							theme={{ dark: "article-dark", light: "light" }}
							value={withoutFrontMatter(revision.content ?? "")}
						/>
					)}
				</div>
			</div>
		</div>
	);
};
